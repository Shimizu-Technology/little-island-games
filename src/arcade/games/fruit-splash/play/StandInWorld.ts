/**
 * The tracer's stand-in board (splash p1.08): flat shapes on the lagoon's launch plane under a straight-on
 * orthographic camera whose bounds are the whole board in lagoon units, so a drawn fruit sits exactly where it can be
 * cut. Fruit are discs, halves are half discs behind them, the water hides everything below the waterline, and each
 * finger's trail is a line drawn last. The 3D lagoon replaces it in splash p1.14, against the same `SplashFrame`.
 *
 * Whole fruit draw in the frame's list order, oldest toss first: disc slot k has `renderOrder` 1 + k, after the halves
 * (0), and writes no depth, so a fruit rising from the next toss is drawn whole over one still falling from the one
 * before. Each disc still tests depth against the halves behind it and the water in front of it.
 */
import {
  BufferAttribute, BufferGeometry, CircleGeometry, Color, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, OrthographicCamera, PlaneGeometry, Scene,
  type WebGLRenderer,
} from 'three';
import { disposeScene } from '../../../kit3d/scene';
import { BAND_HALF, REACH_TOP } from '../splash/tuning';
import { DEPTH, TRAIL_SLOTS, TRAIL_TICKS, type SplashFrame } from './frame';
import type { SplashWorld } from './world';

/** Island fruit colours by look: papaya, mango, star apple, lime. */
export const FRUIT_COLORS = ['#F28C38', '#F6C445', '#9B5FC0', '#7CC24A'] as const;
/** The sleepy puffer fish, a plain grey-blue disc on the stand-in; its own look is splash p1.15's. */
export const PUFFER_COLOR = '#6F8FA6';
const INSIDE_COLORS = ['#FFB27A', '#FFE7A3', '#E9D6F2', '#D9F2B8'] as const;
const SKY = '#BFE6F2', BAND = '#D7F0F6', WATER = '#2E8DA6', SHORE = '#E9D3A1', ISLANDER = '#C97B5A', BASKET = '#A0703E', TRAIL = '#FFFFFF';
const POOL = 8, HALF_POOL = 16, TRAIL_POINTS = TRAIL_TICKS + 2;

export class StandInWorld implements SplashWorld {
  readonly scene = new Scene();
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, -10, 10);
  /** The whole-fruit discs, slot by slot: slot k draws the frame's k-th whole object. */
  readonly fruit: Mesh<CircleGeometry, MeshBasicMaterial>[] = [];
  readonly halves: Mesh<CircleGeometry, MeshBasicMaterial>[] = [];
  private readonly trails: Line<BufferGeometry, LineBasicMaterial>[] = [];
  private readonly splashes: Mesh<CircleGeometry, MeshBasicMaterial>[] = [];
  private readonly basket: Mesh<PlaneGeometry, MeshBasicMaterial>;
  /** The Islander's place, as a plain block until the 3D lagoon draws the child's own Islander (splash p1.14). */
  private readonly islander: Mesh<PlaneGeometry, MeshBasicMaterial>;
  private readonly water: Mesh<PlaneGeometry, MeshBasicMaterial>;

  constructor() {
    this.scene.background = new Color(SKY);
    // The band, faintly, so the stand-in shows where fruit can fly.
    const band = new Mesh(new PlaneGeometry(2 * BAND_HALF, REACH_TOP), new MeshBasicMaterial({ color: BAND }));
    band.position.set(0, REACH_TOP / 2, DEPTH.flip - 0.1);
    this.scene.add(band);
    // The water surface: in front of the launch plane, from the waterline down, so it hides any body below it.
    this.water = new Mesh(new PlaneGeometry(400, 100), new MeshBasicMaterial({ color: WATER }));
    this.water.position.set(0, -50, DEPTH.water);
    this.scene.add(this.water);
    this.islander = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: ISLANDER }));
    this.scene.add(this.islander);
    this.basket = new Mesh(new PlaneGeometry(0.2, 0.12), new MeshBasicMaterial({ color: BASKET }));
    this.scene.add(this.basket);
    const shore = new Mesh(new PlaneGeometry(0.4, 0.06), new MeshBasicMaterial({ color: SHORE }));
    shore.name = 'shore';
    this.scene.add(shore);
    for (let i = 0; i < POOL; i++) {
      const disc = new Mesh(new CircleGeometry(1, 32), new MeshBasicMaterial({ color: FRUIT_COLORS[0], depthWrite: false }));
      disc.renderOrder = 1 + i;
      this.fruit.push(this.add(disc));
    }
    for (let i = 0; i < HALF_POOL; i++) {
      const half = new Mesh(new CircleGeometry(1, 24, 0, Math.PI), new MeshBasicMaterial({ color: INSIDE_COLORS[0] }));
      half.renderOrder = 0;
      this.halves.push(this.add(half));
    }
    for (let i = 0; i < POOL; i++) this.splashes.push(this.add(new Mesh(new CircleGeometry(1, 20, 0, Math.PI), new MeshBasicMaterial({ color: '#E8FAFF', transparent: true }))));
    for (let i = 0; i < TRAIL_SLOTS; i++) {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(TRAIL_POINTS * 3), 3));
      const line = new Line(g, new LineBasicMaterial({ color: TRAIL, depthTest: false, transparent: true, opacity: 0.9 }));
      // The trail is drawn last, over everything, with no depth test.
      line.renderOrder = 10;
      line.frustumCulled = false;
      this.trails.push(this.add(line));
    }
  }

  private add<T extends Mesh | Line>(o: T): T {
    o.visible = false;
    this.scene.add(o);
    return o;
  }

  update(f: SplashFrame) {
    const c = this.camera;
    if (c.left !== f.camera.left || c.right !== f.camera.right || c.top !== f.camera.top || c.bottom !== f.camera.bottom) {
      c.left = f.camera.left;
      c.right = f.camera.right;
      c.top = f.camera.top;
      c.bottom = f.camera.bottom;
      c.updateProjectionMatrix();
    }
    const p = f.islander;
    this.islander.position.set(p.x, p.y + p.height / 2, DEPTH.shore - 0.01);
    this.islander.scale.set(p.width * 0.6, p.height, 1);
    this.basket.position.set(f.basket.x, f.basket.y, DEPTH.shore);
    const shore = this.scene.getObjectByName('shore');
    shore?.position.set(f.basket.x, f.basket.y - 0.08, DEPTH.shore);
    this.fruit.forEach((m, i) => {
      const o = f.objects[i];
      m.visible = !!o;
      if (!o) return;
      m.position.set(o.x, o.y, DEPTH.whole);
      m.scale.set(o.r, o.r, 1);
      m.rotation.z = o.spin;
      // Fading out in the round's end beat (endBeat.ts): see-through by its share.
      const fade = Math.min(1, Math.max(0, o.fade ?? 1));
      if (m.material.transparent !== fade < 1) { m.material.transparent = fade < 1; m.material.needsUpdate = true; }
      m.material.opacity = fade;
      m.material.color.set(o.kind === 'puffer' ? PUFFER_COLOR : FRUIT_COLORS[o.look] ?? FRUIT_COLORS[0]);
    });
    this.halves.forEach((m, i) => {
      const h = f.halves[i];
      m.visible = !!h;
      if (!h) return;
      m.position.set(h.x, h.y, DEPTH.halves);
      m.scale.set(h.r, h.r, 1);
      // Each half's flat side faces the cut.
      m.rotation.z = h.angle + (h.side === 0 ? 0 : Math.PI);
      m.material.color.set(INSIDE_COLORS[h.look] ?? INSIDE_COLORS[0]);
    });
    this.splashes.forEach((m, i) => {
      const s = f.splashes[i];
      m.visible = !!s;
      if (!s) return;
      const grow = (0.05 + 0.15 * s.age) * (s.size ?? 1);
      m.position.set(s.x, 0, DEPTH.water + 0.01);
      m.scale.set(grow, grow, 1);
      m.material.opacity = Math.max(0, 1 - s.age * 2);
    });
    this.trails.forEach((line, i) => {
      const t = f.trails[i];
      line.visible = !!t;
      if (!t) return;
      const pos = line.geometry.getAttribute('position') as BufferAttribute;
      const n = Math.min(t.points.length, TRAIL_POINTS);
      for (let k = 0; k < n; k++) pos.setXYZ(k, t.points[k].x, t.points[k].y, DEPTH.trail);
      pos.needsUpdate = true;
      line.geometry.setDrawRange(0, n);
    });
  }

  render(renderer: WebGLRenderer) {
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    const lines = this.trails.map(l => l.geometry);
    disposeScene(this.scene, lines);
    for (const l of this.trails) l.material.dispose();
  }
}
