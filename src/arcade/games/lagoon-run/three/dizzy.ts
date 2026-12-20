import { BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { merge, paint, type SceneMaterials } from '../../../kit3d/paint';
import { WOBBLE_SECONDS } from '../track/tuning';

/**
 * Dizzy stars: small lilac four-point twinkles, so nobody takes them for the gold five-point stars a child earns.
 * There is one for each second the crab stays close, and they go out one by one.
 * A star passes any one spot DIZZY.count / DIZZY.turnSeconds = 2.5 times a second, under the 3 Hz flash limit.
 */
export const DIZZY = { count: WOBBLE_SECONDS, turnSeconds: 2, radius: .46, size: .17, above: .14, popSeconds: .2 } as const;

const at = new Vector3(), turn = new Quaternion(), size = new Vector3(), m4 = new Matrix4(), zAxis = new Vector3(0, 0, 1);

/** A puffy four-point star facing the camera. */
export function dizzyStar(scale = 1): BufferGeometry {
  const pos: number[] = [], rim = (i: number) => { const a = i / 8 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? .4 : 1; return [Math.cos(a) * r * scale, Math.sin(a) * r * scale, 0]; };
  for (let i = 0; i < 8; i++) {
    const a = rim(i), b = rim((i + 1) % 8);
    pos.push(...a, ...b, 0, 0, .4 * scale, ...b, ...a, 0, 0, -.4 * scale);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const out = paint(g, '#B48CFF'), col = out.getAttribute('color');
  // Pale in the middle, lilac at the points.
  for (let i = 2; i < col.count; i += 3) col.setXYZ(i, .95, .9, 1);
  return merge([out]);
}

/** Highest point of everything on the head (hair and hat too), in the head's own space. */
export function headTop(head: Object3D) {
  let top = 0;
  for (const part of head.children) {
    const geo = (part as Mesh).geometry as BufferGeometry | undefined;
    if (!geo) continue;
    geo.computeBoundingBox();
    top = Math.max(top, geo.boundingBox!.max.y);
  }
  return top;
}

export class DizzyStars {
  readonly root = new Group();
  private stars: InstancedMesh;
  private ink: InstancedMesh;
  private clock = 0;
  private y = 0;

  constructor(mats: SceneMaterials) {
    this.stars = new InstancedMesh(dizzyStar(), mats.glow, DIZZY.count);
    this.ink = new InstancedMesh(dizzyStar(1.28), mats.ink, DIZZY.count);
    this.stars.frustumCulled = this.ink.frustumCulled = false;
    this.root.add(this.stars, this.ink);
    this.root.visible = false;
  }

  /** `left`: one star for each whole or part second. `grown`: 0 to 1, all of them together. `y`: the top of the head. */
  update(left: number, grown: number, x: number, y: number, z: number, dt: number, reduced: boolean) {
    const showing = left > 0 && grown > 0;
    if (!showing) { this.root.visible = false; return; }
    if (!this.root.visible) { this.y = y; this.clock = 0; }
    this.root.visible = true;
    this.clock += dt;
    this.y += (y - this.y) * Math.min(1, dt * 16);
    this.root.position.set(x, (reduced ? y : this.y) + DIZZY.above, z);
    const spin = reduced ? 0 : this.clock / DIZZY.turnSeconds * Math.PI * 2, pop = reduced ? 1 : Math.min(1, this.clock / DIZZY.popSeconds);
    for (let i = 0; i < DIZZY.count; i++) {
      const a = spin + (i + .5) / DIZZY.count * Math.PI * 2, k = DIZZY.size * grown * pop * Math.max(0, Math.min(1, (left - i) * 4));
      m4.compose(at.set(Math.cos(a) * DIZZY.radius, 0, Math.sin(a) * DIZZY.radius), turn.setFromAxisAngle(zAxis, reduced ? 0 : Math.sin(spin + i) * .35), size.setScalar(Math.max(k, 1e-5)));
      this.stars.setMatrixAt(i, m4); this.ink.setMatrixAt(i, m4);
    }
    this.stars.instanceMatrix.needsUpdate = this.ink.instanceMatrix.needsUpdate = true;
  }
}
