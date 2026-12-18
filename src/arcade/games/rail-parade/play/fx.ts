/**
 * What the little moments leave in the garden (spec: Bumps, Pickups, Cozy nest): white cartoon
 * stars and a puff of leaves at a bonk, dizzy stars round the Islander's head on the last heart,
 * the mango's zip into the Islander's hand, and the nest's warm glow and sparkles. A few small
 * shapes of their own, hidden until a moment and laid out from its age alone. With Reduce Motion
 * the stars and the glow stand still in place over the same beat, and nothing flies or spins.
 */
import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Vector3,
  type BufferGeometry,
  type Scene,
} from 'three';
import { ball, inflate, paint, type SceneMaterials } from '../../../kit3d/paint';
import { CAMERA_ELEVATION_DEG, COS_EL, SIN_EL, TO_CAMERA } from '../three/camera';
import { mangoModel } from '../three/pieces';
import { DIZZY_FROM, DIZZY_HZ, NEST_BEAT, ZIP_SECONDS } from './moments';

export const FX_COLOURS = { star: '#FFFFFF', dizzy: '#FFE45C', sparkle: '#FFD66B', leaf: '#6FBF4A', warm: '#FFD27A' } as const;

/** The bonk's stars and leaves play over the bonk's first half second. */
export const BURST_SECONDS = 0.5;
const LEAF_SECONDS = 0.42;
const BURST = 6;
const DIZZY = 3;
const SPARKLES = 6;
const LEAVES = 6;
const STARS = BURST + DIZZY + SPARKLES;
/** A star's reach from its middle at size 1, in squares. */
export const STAR_REACH = 0.13;
/** The dizzy stars' orbit across and front to back, their rise and fall on it, and their size. */
export const DIZZY_ORBIT = [0.36, 0.26] as const;
export const DIZZY_BOB = 0.05;
export const DIZZY_SIZE = 1;
const INK = 0.014;
/** Seen from the camera: across the screen, and up it. */
const ACROSS = new Vector3(1, 0, 0);
const UP = new Vector3(0, COS_EL, -SIN_EL);
const FACING = new Vector3(TO_CAMERA[0], TO_CAMERA[1], TO_CAMERA[2]);

/** A five-pointed star facing the camera, 0.13 square across its points. */
function starGeometry(): BufferGeometry {
  const s = new Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5,
      r = i % 2 ? 0.055 : STAR_REACH;
    if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  s.closePath();
  return paint(new ShapeGeometry(s).rotateX((-CAMERA_ELEVATION_DEG * Math.PI) / 180), FX_COLOURS.star);
}

const ease = (t: number) => 1 - (1 - t) * (1 - t);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

export type At = { x: number; y: number; z: number };

export class MomentFx {
  readonly root = new Group();
  readonly stars: InstancedMesh;
  readonly leaves: InstancedMesh;
  /** The mango caught, on its way into the Islander's hand. */
  readonly zip = new Group();
  readonly glow: Mesh;
  private readonly geos: BufferGeometry[] = [];
  private readonly glowMaterial = new MeshBasicMaterial({ color: FX_COLOURS.warm, transparent: true, depthWrite: false });
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly c = new Color();
  private star = 0;
  private leaf = 0;

  constructor(scene: Scene, materials: Pick<SceneMaterials, 'glow' | 'lit' | 'ink'>) {
    const own = <G extends BufferGeometry>(g: G) => { this.geos.push(g); return g; };
    this.stars = new InstancedMesh(own(starGeometry()), materials.glow, STARS);
    this.leaves = new InstancedMesh(own(ball(0.06, [0, 0, 0], FX_COLOURS.leaf, 6, [1.6, 0.45, 0.9])), materials.lit, LEAVES);
    for (const im of [this.stars, this.leaves]) {
      im.count = 0;
      im.frustumCulled = false;
      this.root.add(im);
    }
    // Every star has its own colour slot from the start, so the shader never changes mid-round.
    for (let i = 0; i < STARS; i++) this.stars.setColorAt(i, this.c.set(FX_COLOURS.star));
    const mango = own(mangoModel());
    this.zip.add(new Mesh(mango, materials.lit), new Mesh(own(inflate(mango, INK)), materials.ink));
    this.glow = new Mesh(own(new RingGeometry(0.72, 1, 32).rotateX(-Math.PI / 2)), this.glowMaterial);
    this.glow.renderOrder = -1;
    this.root.add(this.zip, this.glow);
    this.hideAll();
    scene.add(this.root);
  }

  private hideAll() {
    this.zip.visible = false;
    this.glow.visible = false;
    this.stars.visible = false;
    this.leaves.visible = false;
  }

  /** Start a frame: nothing shows unless asked for below. */
  begin() {
    this.star = 0;
    this.leaf = 0;
    this.hideAll();
  }

  private putStar(x: number, y: number, z: number, size: number, spin: number, colour: string) {
    if (this.star >= STARS || size <= 1e-4) return;
    this.q.setFromAxisAngle(FACING, spin);
    this.m.compose(this.p.set(x, y, z), this.q, this.s.set(size, size, size));
    this.stars.setMatrixAt(this.star, this.m);
    this.stars.setColorAt(this.star, this.c.set(colour));
    this.star++;
  }

  /**
   * The bonk's white stars, `age` seconds in, round `at`, where the camera sees them clear of the
   * Islander; and its leaves, puffing up from `puff` on the ground, where the Islander met something.
   */
  bonk(at: At, puff: At, age: number, reduced: boolean) {
    if (age >= BURST_SECONDS) return;
    const u = age / BURST_SECONDS;
    for (let i = 0; i < BURST; i++) {
      const a = (i / BURST) * Math.PI * 2 + 0.3,
        r = reduced ? 0.32 : 0.12 + 0.42 * ease(clamp01(age / 0.3)),
        size = reduced ? 0.95 : (1.15 - 0.2 * (i % 2)) * (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3),
        dx = Math.cos(a) * r,
        dy = Math.sin(a) * r;
      this.putStar(at.x + ACROSS.x * dx + UP.x * dy, at.y + ACROSS.y * dx + UP.y * dy, at.z + ACROSS.z * dx + UP.z * dy, size, reduced ? 0 : age * 7 + i, FX_COLOURS.star);
    }
    if (reduced || age >= LEAF_SECONDS) return;
    const v = age / LEAF_SECONDS, e = ease(v);
    for (let i = 0; i < LEAVES; i++) {
      const a = (i / LEAVES) * Math.PI * 2 + (i % 3) * 0.4,
        reach = 0.15 + (0.4 + (i % 3) * 0.1) * e,
        y = 0.08 + 0.35 * Math.sin(Math.PI * v) * (1 + (i % 2) * 0.4),
        size = 1 - v * 0.7;
      this.q.setFromAxisAngle(this.p.set(0, 1, 0), a + age * 9);
      this.m.compose(this.p.set(puff.x + Math.cos(a) * reach, y, puff.z + Math.sin(a) * reach * 0.8), this.q, this.s.set(size, size, size));
      this.leaves.setMatrixAt(this.leaf++, this.m);
    }
  }

  /** The last heart's dizzy stars, circling round `over`, a point above the top of the Islander's head. */
  dizzy(over: At, age: number, reduced: boolean) {
    if (age < DIZZY_FROM) return;
    for (let i = 0; i < DIZZY; i++) {
      const a = Math.PI * 2 * ((reduced ? 0 : DIZZY_HZ * (age - DIZZY_FROM)) + i / DIZZY);
      this.putStar(over.x + Math.cos(a) * DIZZY_ORBIT[0], over.y + DIZZY_BOB * Math.sin(a * 2), over.z + Math.sin(a) * DIZZY_ORBIT[1], DIZZY_SIZE, reduced ? 0 : age * 3, FX_COLOURS.dizzy);
    }
  }

  /** The mango, `age` seconds after it was caught, flying from `from` into the hand at `to`. Not shown with Reduce Motion. */
  catch(from: At, to: At, age: number, reduced: boolean) {
    if (reduced || age >= ZIP_SECONDS) return;
    const u = clamp01(age / ZIP_SECONDS), e = u * u * (3 - 2 * u), size = 0.75 - 0.4 * u;
    this.zip.visible = true;
    this.zip.position.set(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e + 0.18 * Math.sin(Math.PI * u), from.z + (to.z - from.z) * e);
    this.zip.scale.setScalar(size);
  }

  /** The nest's warm glow and rising sparkles, `age` seconds into its beat. */
  nest(at: At, age: number, reduced: boolean) {
    if (age < 0 || age >= NEST_BEAT) return;
    const u = age / NEST_BEAT;
    this.glow.visible = true;
    const r = reduced ? 0.75 : 0.35 + 0.8 * ease(u);
    this.glow.position.set(at.x, 0.02, at.z);
    this.glow.scale.set(r, 1, r);
    this.glowMaterial.opacity = reduced ? 0.6 : 0.85 * (1 - u * u);
    if (reduced) return;
    for (let i = 0; i < SPARKLES; i++) {
      const a = (i / SPARKLES) * Math.PI * 2,
        reach = 0.2 + 0.35 * ease(u);
      this.putStar(at.x + Math.cos(a) * reach, 0.35 + 0.8 * ease(u) + 0.08 * (i % 2), at.z + Math.sin(a) * reach * 0.7, 0.75 * (1 - 0.5 * u), age * 5 + i, FX_COLOURS.sparkle);
    }
  }

  /** End the frame: show what was laid out. */
  end() {
    this.stars.count = this.star;
    this.stars.visible = this.star > 0;
    if (this.star > 0) {
      this.stars.instanceMatrix.needsUpdate = true;
      if (this.stars.instanceColor) this.stars.instanceColor.needsUpdate = true;
    }
    this.leaves.count = this.leaf;
    this.leaves.visible = this.leaf > 0;
    if (this.leaf > 0) this.leaves.instanceMatrix.needsUpdate = true;
    this.root.updateMatrixWorld(true);
  }

  dispose() {
    this.root.removeFromParent();
    this.stars.dispose();
    this.leaves.dispose();
    for (const g of this.geos) g.dispose();
    this.glowMaterial.dispose();
  }
}
