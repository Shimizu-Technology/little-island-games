/**
 * Kiko in 3D: the coral crab from the closet, small enough to stand a row behind the Islander.
 * Same Kiko as the pictures: a round coral shell with a cream belly, two big eyes on stalks and two
 * claws. He wears the outfit chosen for the round; the Islander never does.
 *
 * Built for the frame budget: one body mesh (shell, legs, eyes and the outfit, with its own ink
 * line baked in as an inverted hull), one mesh per claw so they can wave, and one flat disc that is
 * his shadow on land or his ripple on water. At most 4 draw calls and well under 6,000 triangles.
 * Units are world units (one square is 1); he stands at y = 0 and faces -z, as the Islander does.
 */
import {
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  Quaternion,
  RingGeometry,
  Shape,
  TorusGeometry,
  Vector3,
  type Material,
} from 'three';
import type { OutfitId } from '../../../progress';
import { CAMERA_COS_EL, CAMERA_SIN_EL } from '../three/camera';
import { ball, cyl, inflate, merge, paint, type SceneMaterials } from '../../../kit3d/paint';

/** Kiko's colours: the coral shell and cream belly of the painted Kiko. */
export const KIKO_COLOURS = {
  shell: '#F0764F',
  shellDark: '#D9573A',
  spot: '#C8492F',
  belly: '#FFD9B0',
  leg: '#E8643F',
  claw: '#F2814F',
  clawTip: '#D9573A',
  eye: '#FFFDF6',
  pupil: '#2B1E19',
  cheek: '#FF9C8E',
  ink: '#2E211B',
  ripple: '#DDFBF4',
} as const;

/** The outfit colours, from the closet's badges. */
const WEAR = {
  straw: '#FFD977',
  brim: '#E5AE44',
  band: '#2E6E73',
  glass: '#8FE4DA',
  frame: '#2E6E73',
  snorkel: '#FFB52E',
  star: '#FFCE45',
  sash: '#936CC4',
} as const;

/** The scene draws the model at this scale. */
export const KIKO_SCALE = 0.86;
/** Top of his eyes as drawn: a crab about half the Islander's 1.35. */
export const KIKO_HEIGHT = 0.62 * KIKO_SCALE;
/**
 * Half the room he takes on the ground as drawn, whichever way he faces, turns, rolls or waves: a
 * whole square and no more. The tests measure the model against it.
 */
export const KIKO_HALF = 0.5;
const INK = 0.012;
/** The shell: an egg lying down, its middle and its half width, height and depth. */
export const SHELL = { x: 0, y: 0.25, z: 0.02, wide: 0.34, high: 0.18, deep: 0.28 } as const;
/** Where each claw's shoulder sits inside the shell, left (-x) and right (+x). */
export const CLAW_PIVOT = { x: 0.245, y: 0.22, z: -0.1 } as const;

export type KikoModel = {
  root: Group;
  /** Shell, legs and eyes; turns, bounces and waddles as one. */
  body: Group;
  clawL: Group;
  clawR: Group;
  /** The contact shadow on land. */
  shadow: Mesh;
  /** The ripple ring while he paddles on water. */
  ripple: Mesh;
  /** How far he reaches on screen from his feet, resting or walking, and with his claws up. */
  reach: { readonly walk: KikoReach; readonly cheer: KikoReach };
  dispose(): void;
};

/** Sides of the outline the game camera sees of him; direction i points at angle 2πi / REACH_SIDES. */
export const REACH_SIDES = 32;
/** For each of those directions, how far he reaches on screen from his feet, in squares, turned any way. */
export type KikoReach = Float64Array;
/** How far he rolls to each side in a hop, and how far his claws swing while paddling. */
export const KIKO_ROLL = 0.1;
export const CLAW_SWING = 0.28;

/**
 * Set both claws: `up` 0 at rest to 1 raised for a cheer. The shoulders slide up to the top edge of
 * the shell and stay inside it, so the arms always join him; raised claws do not swing.
 */
export function poseClaws(k: Pick<KikoModel, 'clawL' | 'clawR'>, up: number, swing: number) {
  const out = CLAW_PIVOT.x,
    lift = CLAW_PIVOT.y + up * 0.13,
    fore = CLAW_PIVOT.z + up * 0.08;
  swing *= 1 - up;
  k.clawL.position.set(-out, lift, fore);
  k.clawR.position.set(out, lift, fore);
  k.clawL.rotation.set(0.15 + swing + up * 1.2, 0, up * 0.25);
  k.clawR.rotation.set(0.15 - swing + up * 1.2, 0, up * -0.25);
}

/** Every way he is drawn with his claws at these heights: rolled to each side and not, claws swung each way and not. */
export const posesAt = (ups: readonly number[]) =>
  ups.flatMap((up) => [-KIKO_ROLL, 0, KIKO_ROLL].flatMap((roll) => [-CLAW_SWING, 0, CLAW_SWING].map((swing) => [up, swing, roll] as const)));

/**
 * Measure his outline from the real geometry, outfit and all. Each corner sweeps a circle as he
 * turns, so what is kept is how wide he gets at each height; the camera then sees each circle as an
 * ellipse. So the reach holds whichever way he faces, and through a spin.
 */
function measureReach(k: Pick<KikoModel, 'root' | 'body' | 'clawL' | 'clawR'>, poses: readonly (readonly [up: number, swing: number, roll: number])[]): KikoReach {
  const BANDS = 64,
    TOP = 1.2,
    wide = new Float64Array(BANDS),
    v = new Vector3();
  for (const [up, swing, roll] of poses) {
    poseClaws(k, up, swing);
    k.body.rotation.set(0, 0, roll);
    k.body.updateMatrixWorld(true);
    k.body.traverse((o) => {
      const pos = (o as Mesh).isMesh ? (o as Mesh).geometry.getAttribute('position') : null;
      for (let i = 0; pos && i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        const band = Math.max(0, Math.min(BANDS - 1, Math.floor((v.y / TOP) * BANDS)));
        wide[band] = Math.max(wide[band], Math.hypot(v.x, v.z));
      }
    });
  }
  poseClaws(k, 0, 0);
  k.body.rotation.set(0, 0, 0);
  const reach = new Float64Array(REACH_SIDES);
  for (let i = 0; i < REACH_SIDES; i++) {
    const a = (i / REACH_SIDES) * Math.PI * 2,
      x = Math.cos(a),
      y = Math.sin(a),
      circle = Math.hypot(x, y * CAMERA_SIN_EL);
    for (let b = 0; b < BANDS; b++)
      if (wide[b]) reach[i] = Math.max(reach[i], KIKO_SCALE * (wide[b] * circle + ((y > 0 ? b + 1 : b) / BANDS) * TOP * y * CAMERA_COS_EL));
  }
  return reach;
}

/** A painted part with its ink line: the inflated copy, wound inside out, drawn in ink by the same material. */
function inked(geo: BufferGeometry, thickness = INK): BufferGeometry {
  const hull = paint(inflate(geo, thickness), KIKO_COLOURS.ink),
    pos = hull.getAttribute('position').array as Float32Array,
    nor = hull.getAttribute('normal').array as Float32Array;
  // Swap the second and third corner of every triangle so the far side faces the camera, and turn
  // the normals inward to match: the hull shows only as a rim around the part.
  for (let i = 0; i < pos.length; i += 9)
    for (const arr of [pos, nor])
      for (let k = 0; k < 3; k++) {
        const t = arr[i + 3 + k];
        arr[i + 3 + k] = arr[i + 6 + k];
        arr[i + 6 + k] = t;
      }
  for (let i = 0; i < nor.length; i++) nor[i] = -nor[i];
  return merge([geo, hull]);
}

/** A five-point star standing upright, facing +z/-z. */
function star(size: number, at: [number, number, number], color: string, tilt = 0): BufferGeometry {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? size * 0.45 : size,
      a = Math.PI / 2 + (i * Math.PI) / 5;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -0.0175);
  g.rotateZ(tilt);
  g.translate(at[0], at[1], at[2]);
  g.computeVertexNormals();
  return paint(g, color);
}

/** The outfit parts that sit on the shell; the island friend wears none. */
export function outfitParts(outfit: OutfitId): BufferGeometry[] {
  switch (outfit) {
    case 'sunhat': {
      // A straw sun hat as wide as his shell, behind the eye stalks so his eyes stay clear, tipped
      // to one side so the camera sees the brim, the band and the side of the crown.
      const hat = merge([
        cyl(0.3, 0.31, 0.025, [0, 0, 0], WEAR.brim, 18),
        cyl(0.29, 0.29, 0.012, [0, 0.018, 0], WEAR.straw, 18),
        cyl(0.135, 0.155, 0.07, [0, 0.055, 0], WEAR.band, 16),
        cyl(0.1, 0.135, 0.1, [0, 0.14, 0], WEAR.straw, 16),
        ball(1, [0, 0.185, 0], WEAR.straw, 12, [0.1, 0.035, 0.1]),
      ]);
      hat.rotateZ(0.3);
      hat.translate(0.02, 0.45, 0.14);
      return [hat];
    }
    case 'explorer': {
      // A diving mask over both eyes, a wide strap round the back of the stalks, which is what the game
      // camera sees, and a mango snorkel standing up beside it.
      const strap = new TorusGeometry(0.16, 0.03, 5, 14);
      strap.rotateX(Math.PI / 2);
      strap.translate(0, 0.53, -0.07);
      return [
        ball(1, [0, 0.53, -0.185], WEAR.frame, 10, [0.21, 0.08, 0.035]),
        ball(1, [0, 0.53, -0.2], WEAR.glass, 10, [0.175, 0.058, 0.03]),
        paint(strap, WEAR.frame),
        cyl(0.036, 0.036, 0.27, [0.225, 0.52, 0], WEAR.snorkel, 8, [0, 0, -0.16]),
        cyl(0.044, 0.044, 0.05, [0.247, 0.655, 0], WEAR.frame, 8, [0, 0, -0.16]),
        cyl(0.03, 0.03, 0.1, [0.205, 0.41, -0.05], WEAR.snorkel, 6, [Math.PI / 2, 0, 0]),
      ];
    }
    case 'starlight': {
      // A purple sash round the shell with three gold stars standing on it, like the closet's stars.
      const sash = new TorusGeometry(0.27, 0.022, 5, 18);
      sash.rotateX(Math.PI / 2);
      sash.scale(1.18, 1, 0.95);
      sash.translate(0, 0.33, 0.04);
      return [
        paint(sash, WEAR.sash),
        star(0.075, [-0.17, 0.47, 0.12], WEAR.star, 0.25),
        star(0.095, [0, 0.5, 0.17], WEAR.star),
        star(0.075, [0.17, 0.47, 0.12], WEAR.star, -0.25),
      ];
    }
    default:
      return [];
  }
}

/** The arm: from the shoulder, where the claw turns, to the middle of the mitt. */
function armGeometry(x: number, y: number, z: number): BufferGeometry {
  const to = new Vector3(x, y, z),
    arm = new CylinderGeometry(0.03, 0.036, to.length(), 6, 1);
  arm.translate(0, to.length() / 2, 0);
  arm.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), to.normalize()));
  return paint(arm, KIKO_COLOURS.leg);
}

/** One claw: a short arm and a big two-fingered pincer, hanging from its pivot. `side` is -1 left, +1 right. */
function clawGeometry(side: -1 | 1): BufferGeometry {
  const x = side;
  return inked(
    merge([
      armGeometry(x * 0.12, 0.08, -0.12),
      // The mitt and its upper finger make the pincer's V.
      ball(0.092, [x * 0.12, 0.08, -0.12], KIKO_COLOURS.claw, 9, [0.9, 0.85, 1.25]),
      ball(0.05, [x * 0.1, 0.17, -0.2], KIKO_COLOURS.claw, 7, [0.9, 1.25, 1.2]),
      ball(0.03, [x * 0.145, 0.13, -0.22], KIKO_COLOURS.clawTip, 5),
    ]),
  );
}

/** The shell, belly, legs, eyes and the outfit, merged into one painted part. */
function bodyGeometry(outfit: OutfitId): BufferGeometry {
  const parts: BufferGeometry[] = [];
  // Three legs a side, bent out and down.
  for (const side of [-1, 1] as const)
    for (let i = 0; i < 3; i++) {
      const z = -0.07 + i * 0.12;
      parts.push(cyl(0.032, 0.016, 0.2, [side * 0.32, 0.1, z], KIKO_COLOURS.leg, 5, [0, -side * (i - 1) * 0.35, side * 0.95]));
    }
  const shell = inked(ball(1, [SHELL.x, SHELL.y, SHELL.z], KIKO_COLOURS.shell, 14, [SHELL.wide, SHELL.high, SHELL.deep]));
  const belly = ball(1, [0, 0.19, -0.04], KIKO_COLOURS.belly, 10, [0.29, 0.11, 0.24]);
  const spots = [
    ball(0.045, [-0.13, 0.41, 0.06], KIKO_COLOURS.spot, 5, [1, 0.35, 1]),
    ball(0.035, [0.1, 0.415, 0.1], KIKO_COLOURS.spot, 5, [1, 0.35, 1]),
    ball(0.03, [0.17, 0.39, -0.03], KIKO_COLOURS.spot, 5, [1, 0.35, 1]),
  ];
  // Cheeks and a smile on the front, seen when he turns toward the camera.
  const smile = new TorusGeometry(0.06, 0.013, 4, 8, Math.PI);
  smile.rotateZ(Math.PI);
  smile.translate(0, 0.27, -0.27);
  const face = [
    paint(smile, KIKO_COLOURS.pupil),
    ball(0.035, [-0.16, 0.28, -0.24], KIKO_COLOURS.cheek, 6, [1, 0.7, 0.5]),
    ball(0.035, [0.16, 0.28, -0.24], KIKO_COLOURS.cheek, 6, [1, 0.7, 0.5]),
  ];
  // Big friendly eyes on stalks. The pupils sit high on the front of each eye so they read from
  // the game camera behind and above him, looking where he faces.
  const eyes: BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const ex = side * 0.105,
      ey = 0.52,
      ez = -0.1;
    eyes.push(cyl(0.026, 0.032, 0.17, [side * 0.095, 0.43, -0.08], KIKO_COLOURS.shell, 6, [0, 0, side * -0.12]));
    eyes.push(inked(ball(0.088, [ex, ey, ez], KIKO_COLOURS.eye, 10)));
    const px = ex + side * 0.012,
      py = ey + 0.088 * 0.8,
      pz = ez - 0.088 * 0.52;
    eyes.push(ball(0.052, [px, py, pz], KIKO_COLOURS.pupil, 8, [1, 0.75, 1]));
    eyes.push(ball(0.017, [px - side * 0.016, py + 0.035, pz + 0.004], KIKO_COLOURS.eye, 5));
  }
  const wear = outfitParts(outfit).map((g) => inked(g));
  return merge([inked(merge(parts)), shell, belly, ...spots, ...face, ...eyes, ...wear]);
}

export type KikoMaterials = Pick<SceneMaterials, 'lit' | 'glow' | 'shadow'>;

/** Build Kiko for one round, wearing `outfit`, with the scene's shared materials. */
export function buildKiko(outfit: OutfitId, materials: KikoMaterials): KikoModel {
  const geometries: BufferGeometry[] = [];
  const own = <G extends BufferGeometry>(g: G) => (geometries.push(g), g);
  const mesh = (g: BufferGeometry, m: Material) => new Mesh(own(g), m);

  const root = new Group(),
    body = new Group(),
    clawL = new Group(),
    clawR = new Group();
  root.name = 'kiko';
  body.add(mesh(bodyGeometry(outfit), materials.lit));
  clawL.add(mesh(clawGeometry(-1), materials.lit));
  clawR.add(mesh(clawGeometry(1), materials.lit));
  body.add(clawL, clawR);
  const parts = { root, body, clawL, clawR },
    reach = { walk: measureReach(parts, posesAt([0])), cheer: measureReach(parts, posesAt([0, 0.3, 0.6, 1])) };

  const shadow = mesh(new CircleGeometry(0.36, 14).rotateX(-Math.PI / 2), materials.shadow);
  shadow.position.y = 0.012;
  shadow.renderOrder = -1;
  const ring = paint(new RingGeometry(0.3, 0.4, 18).rotateX(-Math.PI / 2), KIKO_COLOURS.ripple);
  const ripple = mesh(ring, materials.glow);
  ripple.visible = false;
  root.add(shadow, ripple, body);

  return {
    root,
    body,
    clawL,
    clawR,
    shadow,
    ripple,
    reach,
    dispose() {
      root.removeFromParent();
      for (const g of geometries) g.dispose();
      geometries.length = 0;
    },
  };
}

/** Count Kiko's own draw calls and triangles as the renderer would draw them now. */
export function kikoFrameStats(root: Group): { drawCalls: number; triangles: number } {
  let drawCalls = 0,
    triangles = 0;
  const visit = (o: Group | Mesh, shown: boolean) => {
    const visible = shown && o.visible;
    if (!visible) return;
    if ((o as Mesh).isMesh) {
      const g = (o as Mesh).geometry,
        idx = g.getIndex(),
        n = idx ? idx.count : g.getAttribute('position').count;
      drawCalls++;
      triangles += Math.floor(n / 3);
    }
    for (const c of o.children) visit(c as Group, visible);
  };
  visit(root, true);
  return { drawCalls, triangles };
}
