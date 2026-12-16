import type { Material } from 'three';
import { AmbientLight, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, Scene, Quaternion, Vector3, Euler, type BufferGeometry, type WebGLRenderer } from 'three';
import type { OutfitId } from '../../../progress';
import type { WorldId } from '../../../types';
import { lagoonLook } from '../look';
import { CAR_LENGTH, LANE_WIDTH, MARKER_METRES, ROLL_SECONDS, laneX } from '../track/tuning';
import { obstacleAt, isLearning, type RunState } from '../track/engine';
import type { Obstacle } from '../track/course';
import { buildKai, poseKai, type KaiRig } from './kai';
import { arch, bar, hurdle, number, pickup, ramp, shell, stack, trolley } from './props';
import { backdrop, ground, markerPost, railbed, sideProp, sky, SIDE_KINDS, SLEEPER, type SceneLook } from './scenery';
import { bend, glow, lit } from './paint';

/** Camera rig, relative to Kai's feet. Tuned against the genre reference (see docs/LAGOON_RUN_3D.md). */
export const CAMERA = { behind: 6.2, height: 3.5, lookAhead: 10, lookHeight: .9, follow: .72, rise: .62, vfov: 66, minHfov: 52 };

const v = new Vector3(), q = new Quaternion(), e = new Euler(), m4 = new Matrix4(), one = new Vector3(1, 1, 1);

function sceneLook(world: WorldId): SceneLook {
  const l = lagoonLook(world);
  return { skyTop: l.sky[0], skyHorizon: l.sky[1], sea: l.water[0], seaFar: l.water[0], sand: '#F1D7A6', sandShade: '#DFBC82', ridge: l.hills[1], sun: l.sun[2] };
}

type Pool = { geo: BufferGeometry; free: Mesh[]; used: Map<number, Mesh> };

export class LagoonWorld {
  scene = new Scene();
  camera = new PerspectiveCamera(CAMERA.vfov, .5, .1, 460);
  kai: KaiRig;
  private track = new Group();
  private props = new Group();
  private rail: Mesh;
  private railLength = SLEEPER * 140;
  private sky: Mesh;
  private far: Group = new Group();
  private pools = new Map<string, Pool>();
  private shells: InstancedMesh;
  private sideSlots: { mesh: Mesh; key: number }[] = [];
  private sideGeos: BufferGeometry[][] = [];
  private markers: Mesh[] = [];
  private gateNumbers = new Map<string, BufferGeometry>();
  private phase = 0;
  private cam = { x: 0, y: CAMERA.height, shake: 0 };
  private rollStart = -1;
  private look: SceneLook;

  constructor(world: WorldId, outfit: OutfitId) {
    this.look = sceneLook(world);
    const L = this.look, scene = this.scene;
    scene.fog = new Fog(L.skyHorizon, 110, 215);
    scene.add(new HemisphereLight('#FFF8EC', '#C9A77A', 1.55));
    scene.add(new AmbientLight('#FFFFFF', .25));
    const sun = new DirectionalLight('#FFF1D6', 1.9); sun.position.set(-4, 10, 6); scene.add(sun);
    this.sky = sky(L); scene.add(this.sky);
    const bd = backdrop(L); this.far.add(bd.far, bd.sun); scene.add(this.far);
    scene.add(ground(L));
    this.rail = new Mesh(railbed(this.railLength), lit);
    this.track.add(this.rail);
    scene.add(this.track, this.props);
    for (let side = 0; side < 2; side++) this.sideGeos.push(Array.from({ length: SIDE_KINDS }, (_, k) => sideProp(k, side ? 1 : -1, L)));
    for (let i = 0; i < 64; i++) { const mesh = new Mesh(this.sideGeos[0][0], lit); mesh.visible = false; this.props.add(mesh); this.sideSlots.push({ mesh, key: -1 }); }
    const post = markerPost();
    for (let i = 0; i < 6; i++) { const mesh = new Mesh(post, lit); mesh.visible = false; this.props.add(mesh); this.markers.push(mesh); }
    this.shells = new InstancedMesh(shell(), glow, 160);
    this.shells.frustumCulled = false;
    this.props.add(this.shells);
    this.kai = buildKai(outfit);
    scene.add(this.kai.root);
  }

  private pool(key: string, make: () => BufferGeometry): Pool {
    let p = this.pools.get(key);
    if (!p) { p = { geo: make(), free: [], used: new Map() }; this.pools.set(key, p); }
    return p;
  }
  private take(p: Pool, id: number, material: Material = lit) {
    let mesh = p.used.get(id);
    if (!mesh) {
      mesh = p.free.pop() ?? new Mesh(p.geo, material);
      if (!mesh.parent) this.props.add(mesh);
      mesh.visible = true; p.used.set(id, mesh);
    }
    return mesh;
  }
  /** Release meshes not touched this frame. */
  private sweep(seen: Set<string>) {
    for (const [key, p] of this.pools) for (const [id, mesh] of p.used) if (!seen.has(key + ':' + id)) { mesh.visible = false; p.used.delete(id); p.free.push(mesh); }
  }
  private obstacleKey(o: Obstacle) {
    switch (o.kind) {
      case 'hurdle': return { key: 'hurdle' + o.look, make: () => hurdle(o.look) };
      case 'bar': return { key: 'bar' + o.look, make: () => bar(o.look) };
      case 'stack': return { key: 'stack' + o.look, make: () => stack(o.look) };
      case 'ramp': return { key: 'ramp', make: ramp };
      case 'trolley': return { key: `tram${o.cars}-${o.look}-${o.speed > 0 ? 1 : 0}`, make: () => trolley(o.cars, o.look, o.speed > 0) };
    }
  }

  /** Lay out the frame for `s`, eased toward the camera's previous pose. */
  update(s: RunState, dt: number, aspect: number, reduced: boolean) {
    const d = s.distance, z = (at: number) => -(at - d);
    // Gait: about 2.6 strides per second at the base speed, a little faster as speed climbs.
    this.phase += dt * (8.5 + s.speed * .32);
    if (s.roll > 0 && this.rollStart < 0) this.rollStart = s.time;
    if (s.roll <= 0) this.rollStart = -1;
    poseKai(this.kai, {
      phase: this.phase, lean: s.laneTime > 0 ? Math.sign(s.lane - s.laneFrom) : 0, air: s.grounded ? 0 : 1, vy: s.vy,
      roll: s.roll > 0 ? 1 : 0, rollAge: this.rollStart < 0 ? 0 : Math.min(ROLL_SECONDS, s.time - this.rollStart), kite: s.kite > 0,
      crash: s.crash, stumble: s.wobble > 3 ? 1 : 0, land: 0, blink: (s.recover > 0 || s.lives.invulnerable > 0) && Math.floor(s.time * 12) % 2 === 0,
      heightAboveSupport: s.y - s.support,
    });
    this.kai.root.position.set(s.x, s.y, 0);

    // Camera: trails Kai sideways and up onto roofs, with a little lag; never inside obstacles.
    const k = Math.min(1, dt * 9), ky = Math.min(1, dt * 5);
    this.cam.x += (s.x * CAMERA.follow - this.cam.x) * k;
    const targetY = CAMERA.height + Math.min(s.kite > 0 ? 6 : 3.2, Math.max(s.support, s.kite > 0 ? s.y : 0)) * CAMERA.rise;
    this.cam.y += (targetY - this.cam.y) * ky;
    if (s.cue === 'crash' || s.cue === 'stumble') this.cam.shake = Math.max(this.cam.shake, reduced ? 0 : s.cue === 'crash' ? .35 : .18);
    this.cam.shake = Math.max(0, this.cam.shake - dt);
    const shake = this.cam.shake > 0 ? Math.sin(s.time * 60) * this.cam.shake * .5 : 0;
    const cam = this.camera;
    const vfov = aspect >= 1 ? Math.max(46, CAMERA.vfov * .78) : CAMERA.vfov;
    const hfov = 2 * Math.atan(Math.tan(vfov * Math.PI / 360) * aspect) * 180 / Math.PI;
    cam.fov = hfov < CAMERA.minHfov ? 2 * Math.atan(Math.tan(CAMERA.minHfov * Math.PI / 360) / aspect) * 180 / Math.PI : vfov;
    cam.aspect = aspect;
    cam.position.set(this.cam.x + shake, this.cam.y, CAMERA.behind);
    cam.lookAt(this.cam.x * .85, CAMERA.lookHeight + (this.cam.y - CAMERA.height), -CAMERA.lookAhead);
    cam.updateProjectionMatrix();
    this.far.position.x = this.cam.x;
    this.sky.position.set(this.cam.x, 0, 0);

    // Railbed scrolls by whole sleepers; side props are hashed per 7 m slot so they never pop.
    this.rail.position.z = 14 - (d % SLEEPER);
    const slot = 7, first = Math.floor((d - 14) / slot), seen = new Set<string>();
    let n = 0;
    for (let i = first; i < first + 30 && n < this.sideSlots.length - 1; i++) for (const side of [0, 1]) {
      const h = Math.imul(i * 2 + side + 7, 2654435761) >>> 0, kind = h % 9 < 3 ? 0 : h % 9 < 4 ? 5 : (h >>> 4) % SIDE_KINDS;
      if ((h >>> 9) % 5 === 0 && kind !== 0) continue;
      const slotMesh = this.sideSlots[n++], key = (h ^ i) >>> 0;
      if (slotMesh.key !== key) { slotMesh.mesh.geometry = this.sideGeos[side][kind]; slotMesh.key = key; }
      slotMesh.mesh.visible = true;
      slotMesh.mesh.position.set((side ? 1 : -1) * (LANE_WIDTH * 1.5 + 1.2 + ((h >>> 12) % 3) * .7), 0, z(i * slot + ((h >>> 15) % 3)));
    }
    for (; n < this.sideSlots.length; n++) this.sideSlots[n].mesh.visible = false;

    // Trail markers.
    const learn = isLearning(s);
    for (let i = 0; i < this.markers.length; i++) {
      const at = (Math.floor(d / MARKER_METRES) + i) * MARKER_METRES, mk = this.markers[i];
      mk.visible = !learn && at > 0 && at - d < 200;
      mk.position.set(-(LANE_WIDTH * 1.5 + .7), 0, z(at));
    }

    // Obstacles and pickups.
    let shellCount = 0;
    for (const sec of s.sections) {
      if (sec.start > d + 205 || sec.start + sec.length + 60 < d - 12) continue;
      for (const o of sec.obstacles) {
        const near = obstacleAt(o, s.time), far = near + o.length;
        if (near > d + 205 || far < d - 12) continue;
        const { key, make } = this.obstacleKey(o), p = this.pool(key, make), mesh = this.take(p, o.id);
        seen.add(key + ':' + o.id);
        mesh.position.set(laneX(o.lane), 0, z(near));
      }
      for (const pk of sec.pickups) {
        if (s.taken.includes(pk.id) || pk.at > d + 160 || pk.at < d - 4) continue;
        const key = 'power-' + pk.power, p = this.pool(key, () => pickup(pk.power)), mesh = this.take(p, pk.id, glow);
        seen.add(key + ':' + pk.id);
        mesh.position.set(laneX(pk.lane), 1.1 + Math.sin(s.time * 3 + pk.id) * .12, z(pk.at));
        mesh.rotation.y = s.time * 2.4;
      }
      for (const sh of sec.shells) {
        if (shellCount >= 160 || sh.at > d + 150 || sh.at < d - 2 || s.collected.includes(sh.id)) continue;
        let x = laneX(sh.lane), y = sh.y, zz = z(sh.at);
        // Shell Magnet pulls nearby shells into Kai.
        if (s.magnet > 0 && sh.at - d < 18) { const t = 1 - (sh.at - d) / 18; x += (s.x - x) * t * t; y += (s.y + .8 - y) * t * t; }
        e.set(0, s.time * 3 + sh.id, 0); q.setFromEuler(e); v.set(x, y + Math.sin(s.time * 4 + sh.id) * .06, zz);
        this.shells.setMatrixAt(shellCount++, m4.compose(v, q, one));
      }
    }
    for (const g of learn ? s.gates : []) {
      if (g.done || g.at > d + 200 || g.at < d - 4) continue;
      const frame = this.pool('arch', arch), mesh = this.take(frame, g.id);
      seen.add('arch:' + g.id);
      mesh.position.set(0, 0, z(g.at));
      g.fact.choices.forEach((value, lane) => {
        const key = 'num' + value, p = this.pool(key, () => number(value, '#1F5F7A')), id = g.id * 4 + lane, num = this.take(p, id);
        seen.add(key + ':' + id);
        num.position.set(laneX(lane), 2.3, z(g.at) + .12);
      });
    }
    this.shells.count = shellCount;
    this.shells.instanceMatrix.needsUpdate = true;
    this.sweep(seen);
    bend.value = reduced ? .0003 : .00055;
  }

  render(renderer: WebGLRenderer) { renderer.render(this.scene, this.camera); }
  dispose() { for (const p of this.pools.values()) p.geo.dispose(); }
}
export const TRAM_LENGTH = CAR_LENGTH;
