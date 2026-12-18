/**
 * What a hit leaves in the world: rings and drops on the water, or a puff of sand by the road. A
 * few small shapes of their own, hidden until a hit and laid out from its age alone. With Reduce
 * Motion the rings, drops and puff stand still for as long as the still pose does.
 */
import {
  CircleGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  RingGeometry,
  SphereGeometry,
  type Scene,
} from 'three';
import type { CrossingImpact } from '../crossing/engine';
import { CENTER_COLUMN } from '../three/camera';
import { ROW_SURFACE_Y } from '../three/rows';

export const FX_COLOURS = { ring: '#F2FFFC', drop: '#DDF8FF', puff: '#F6E3B8' } as const;
/** Seconds between two rings, and how long one takes to spread and fade. */
const RING_EVERY = 0.13;
const RING_SECONDS = 0.6;
const RINGS = 3;
const BITS = 10;
/** Drops leave with the plop. */
const DROPS_FROM = 0.1;
const DROP_SECONDS = 0.66;
const PUFF_SECONDS = 0.42;
const GRAVITY = 9.5;

export class HitFx {
  readonly root = new Group();
  private readonly rings: { mesh: Mesh; material: MeshBasicMaterial }[] = [];
  private readonly ringShape = new RingGeometry(0.8, 1, 28).rotateX(-Math.PI / 2);
  private readonly bitShape = new SphereGeometry(1, 7, 5);
  private readonly bitMaterial = new MeshLambertMaterial({ color: FX_COLOURS.drop });
  private readonly bits: InstancedMesh;
  private readonly foam: { mesh: Mesh; material: MeshBasicMaterial };
  private readonly foamShape = new CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  private readonly mat = new Matrix4();

  constructor(scene: Scene) {
    const flat = (shape: RingGeometry | CircleGeometry) => {
      const material = new MeshBasicMaterial({ color: FX_COLOURS.ring, transparent: true, depthWrite: false }),
        mesh = new Mesh(shape, material);
      this.root.add(mesh);
      return { mesh, material };
    };
    this.foam = flat(this.foamShape);
    for (let i = 0; i < RINGS; i++) this.rings.push(flat(this.ringShape));
    this.bits = new InstancedMesh(this.bitShape, this.bitMaterial, BITS);
    this.bits.frustumCulled = false;
    this.root.add(this.bits);
    this.root.visible = false;
    scene.add(this.root);
  }

  hide() {
    this.root.visible = false;
  }

  /** Lay out the hit `age` seconds in. */
  show(impact: CrossingImpact, age: number, reduced: boolean) {
    const water = impact.kind === 'splash';
    this.root.visible = true;
    this.root.position.set(impact.x - CENTER_COLUMN, water ? ROW_SURFACE_Y.lagoon + 0.02 : 0, -impact.row + (water ? 0 : 0.64));
    for (let i = 0; i < RINGS; i++) {
      const { mesh, material } = this.rings[i],
        t = reduced ? 0.25 + i * 0.22 : (age - DROPS_FROM - i * RING_EVERY) / RING_SECONDS;
      mesh.visible = water && t > 0 && t < 1;
      if (!mesh.visible) continue;
      const r = 0.25 + 0.95 * (1 - (1 - t) * (1 - t));
      mesh.position.y = 0.002 * i;
      mesh.scale.set(r, 1, r);
      material.opacity = reduced ? 0.85 - i * 0.2 : 0.95 * (1 - t);
    }
    const f = reduced ? 0.3 : (age - 0.06) / 0.5;
    this.foam.mesh.visible = water && f > 0 && f < 1;
    if (this.foam.mesh.visible) {
      const r = 0.3 + 0.25 * f;
      this.foam.mesh.scale.set(r, 1, r);
      this.foam.material.opacity = 0.8 * (1 - f);
    }
    this.layBits(water, age, reduced);
  }

  private layBits(water: boolean, age: number, reduced: boolean) {
    this.bitMaterial.color.set(water ? FX_COLOURS.drop : FX_COLOURS.puff);
    const t = reduced ? 0.24 : water ? age - DROPS_FROM : age,
      life = water ? DROP_SECONDS : PUFF_SECONDS;
    this.bits.visible = t > 0 && t < life;
    if (!this.bits.visible) return;
    for (let i = 0; i < BITS; i++) {
      // Every bit has its own way out, the same each time.
      const a = (i / BITS) * Math.PI * 2 + (i % 3) * 0.35,
        u = t / life;
      let reach: number, y: number, size: number;
      if (water) {
        reach = (0.75 + (i % 4) * 0.28) * t;
        y = (2.6 + (i % 3) * 0.6) * t - 0.5 * GRAVITY * t * t;
        size = y < -0.02 ? 0 : 0.085 - (i % 3) * 0.016;
      } else {
        const e = 1 - (1 - u) * (1 - u);
        reach = 0.22 + (0.42 + (i % 3) * 0.12) * e;
        y = 0.08 + 0.2 * e * (1 + (i % 2) * 0.6);
        size = 0.15 * (1 - u) * (1 - (i % 3) * 0.2);
      }
      this.mat.makeScale(size, size, size).setPosition(Math.cos(a) * reach, y, Math.sin(a) * reach * (water ? 0.8 : 0.7));
      this.bits.setMatrixAt(i, this.mat);
    }
    this.bits.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.root.removeFromParent();
    this.bits.dispose();
    for (const g of [this.ringShape, this.bitShape, this.foamShape]) g.dispose();
    for (const m of [this.bitMaterial, this.foam.material, ...this.rings.map((r) => r.material)]) m.dispose();
  }
}
