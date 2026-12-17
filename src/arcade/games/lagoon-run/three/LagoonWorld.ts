import { AmbientLight, DirectionalLight, Fog, Group, HemisphereLight, InstancedMesh, Matrix4, Mesh, PerspectiveCamera, PlaneGeometry, Scene, Quaternion, Vector3, Euler, type BufferGeometry, type Material, type WebGLRenderer } from 'three';
import type { OutfitId } from '../../../progress';
import type { IslanderLook } from '../../../../islander/look';
import type { WorldId } from '../../../types';
import { lagoonLook } from '../look';
import { CAR_LENGTH, CRASH_SECONDS, LANE_WIDTH, MARKER_METRES, ROLL_SECONDS, laneX } from '../track/tuning';
import { obstacleAt, isLearning, type RunState } from '../track/engine';
import type { Obstacle } from '../track/course';
import { buildRunner, poseRunner, type RunnerRig } from './runner';
import { arch, bar, crabBody, crabClaw, crabLeg, hurdle, number, pickup, ramp, shell, stack, trolley } from './props';
import { backdrop, ground, markerPost, railbed, sideProp, sky, SIDE_KINDS, RAIL_PERIOD, SLEEPER, type SceneLook } from './scenery';
import { bend, glow, gold, lit, shadowMat } from './paint';

/**
 * Camera rig, relative to the runner's feet, matched to the genre reference composition on a portrait
 * phone: horizon ≈21% from the top, feet ≈83%, the runner ≈17% of the screen, lanes ≈77% of the width
 * apart. See little-island-games-artifacts/v4/run-real-feel/reference/REFERENCE.md.
 */
export const CAMERA = { height: 4.8, behind: 6.5, pitch: 17.8, vfov: 60, landscapeVfov: 46, follow: .73, followSmooth: .075, riseSmooth: .14 };

const v = new Vector3(), q = new Quaternion(), e = new Euler(), m4 = new Matrix4(), one = new Vector3(1, 1, 1);

function sceneLook(world: WorldId): SceneLook {
  const l = lagoonLook(world);
  return { skyTop: l.sky[0], skyHorizon: l.sky[1], sea: l.water[0], seaFar: l.water[0], sand: '#F1D7A6', sandShade: '#DFBC82', ridge: l.hills[1], ridgeNear: l.hills[2], sun: l.sun[2] };
}

type Pool = { geo: BufferGeometry; free: Mesh[]; used: Map<number, Mesh> };

export class LagoonWorld {
  scene = new Scene();
  camera = new PerspectiveCamera(CAMERA.vfov, .5, .1, 460);
  runner: RunnerRig;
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
  private phase = 0;
  private cam = { x: 0, vx: 0, rise: 0, vr: 0, shake: 0 };
  private rollStart = -1;
  /** Visual crash clock: runs on frame time, so the stagger and push-in finish even after the run ends. */
  private crashT = 0;
  /** Hearts lost so far; a rise means a hit landed this frame, whatever cue fired after it. */
  private lastBumps = -1;
  /** Frame clock for the shake wobble, so it keeps moving after the run ends. */
  private clock = 0;
  private look: SceneLook;
  private crab = new Group();
  private crabLegs: Group[] = [];
  private crabClaws: Group[] = [];
  private crabZ = 14;

  constructor(world: WorldId, outfit: OutfitId, look: IslanderLook) {
    this.look = sceneLook(world);
    const L = this.look, scene = this.scene;
    scene.fog = new Fog(L.skyHorizon, 110, 215);
    // A low warm sun from the front left and a cooler sky fill: every prop gets a lit side and a shaded side.
    scene.add(new HemisphereLight('#E8F4FF', '#B8946A', 1.15));
    scene.add(new AmbientLight('#FFFFFF', .12));
    const sun = new DirectionalLight('#FFE9C7', 2.6); sun.position.set(-7, 9, 3); scene.add(sun);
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
    this.shells = new InstancedMesh(shell(), gold, 160);
    this.shells.frustumCulled = false;
    this.props.add(this.shells);
    this.runner = buildRunner(look, outfit);
    scene.add(this.runner.root);
    // The chasing coconut crab, facing the runner's back.
    this.crab.add(new Mesh(crabBody(), lit));
    const leg = crabLeg(), claw = crabClaw();
    for (let i = 0; i < 6; i++) {
      const g = new Group(), side = i < 3 ? -1 : 1;
      g.position.set(side * .95, .95, -.3 + (i % 3) * .45); g.rotation.z = side * 1.1; g.add(new Mesh(leg, lit));
      this.crab.add(g); this.crabLegs.push(g);
    }
    for (const side of [-1, 1]) {
      const g = new Group(); g.position.set(side * .75, 1.2, -.85); g.rotation.set(-1.2, 0, side * .5); g.add(new Mesh(claw, lit));
      this.crab.add(g); this.crabClaws.push(g);
    }
    this.crab.scale.setScalar(.5);
    scene.add(this.crab);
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
    // A hit starts the shake and push-in once. Key it on hearts lost (bumps), not the last cue: a later
    // substep in the same frame can overwrite the 'crash' cue. Learning runs count wrong arches as bumps.
    if (!isLearning(s)) {
      if (this.lastBumps >= 0 && s.bumps > this.lastBumps) { this.crashT = CRASH_SECONDS; this.cam.shake = Math.max(this.cam.shake, reduced ? 0 : .3); }
      this.lastBumps = s.bumps;
    }
    this.crashT = Math.max(0, this.crashT - dt);
    this.clock += dt;
    // Gait: about 2.6 strides per second at the base speed, a little faster as speed climbs.
    if (s.status === 'playing') this.phase += dt * (8.5 + s.speed * .32);
    if (s.roll > 0 && this.rollStart < 0) this.rollStart = s.time;
    if (s.roll <= 0) this.rollStart = -1;
    poseRunner(this.runner, {
      phase: this.phase, lean: s.laneTime > 0 ? Math.sign(s.lane - s.laneFrom) : 0, air: s.grounded ? 0 : 1, vy: s.vy,
      roll: s.roll > 0 ? 1 : 0, rollAge: this.rollStart < 0 ? 0 : Math.min(ROLL_SECONDS, s.time - this.rollStart), kite: s.kite > 0,
      crash: this.crashT, stumble: s.wobble > 3 ? 1 : 0, land: 0,
      // Two flashes a second, under the 3 Hz flash limit; Reduce Motion shows the runner steadily.
      // Never blink the runner away once the run has ended: the game-over stagger must stay visible.
      blink: !reduced && s.status === 'playing' && (s.recover > 0 || s.lives.invulnerable > 0) && Math.floor(s.time * 4) % 2 === 0,
      heightAboveSupport: s.y - s.support,
    });
    // A lane change is a little sideways hop with a bank into the turn, not a slide.
    const swing = s.laneTime > 0 && s.grounded && s.roll <= 0 ? Math.sin(Math.PI * (1 - s.laneTime / s.laneSeconds)) : 0;
    this.runner.root.position.set(s.x, s.y + swing * .14, 0);
    this.runner.root.rotation.z = -Math.sign(s.lane - s.laneFrom) * swing * .16;
    // The crab closes in at the start of a run and after a side bump, then drops back out of view.
    const chasing = s.status === 'playing' && !isLearning(s) && (s.time < 3.3 || s.wobble > 0);
    this.crabZ += ((chasing ? 2.3 : 16) - this.crabZ) * Math.min(1, dt * (chasing ? 6 : 1.5));
    this.crab.visible = this.crabZ < 15;
    this.crab.position.set(s.x * .9, s.support * .9, this.crabZ);
    const scuttle = this.phase * 1.4;
    this.crabLegs.forEach((g, i) => { g.rotation.x = Math.sin(scuttle + i * 1.7) * .45; });
    this.crabClaws.forEach((g, i) => { g.rotation.x = -1.2 + Math.sin(scuttle * .5 + i * Math.PI) * .35; });

    // Camera: translates (never yaws) toward 73% of the runner's lane offset on a critically damped
    // spring, so the runner visibly overshoots then the view settles. It rises onto roofs and kites,
    // but not for ordinary jumps.
    const c = this.cam;
    [c.x, c.vx] = smoothDamp(c.x, s.x * CAMERA.follow, c.vx, CAMERA.followSmooth, dt);
    const lift = s.kite > 0 ? Math.min(6, s.y) * .7 : Math.min(3.2, s.support);
    [c.rise, c.vr] = smoothDamp(c.rise, lift, c.vr, CAMERA.riseSmooth, dt);
    c.shake = Math.max(0, c.shake - dt);
    const shake = c.shake > 0 ? Math.sin(this.clock * 55) * c.shake * .35 : 0;
    const cam = this.camera;
    cam.fov = aspect >= .9 ? CAMERA.landscapeVfov : CAMERA.vfov;
    cam.aspect = aspect;
    // A frontal crash pushes the camera in briefly toward the runner.
    const push = reduced ? 0 : Math.sin(Math.min(1, this.crashT / CRASH_SECONDS) * Math.PI) * 1.6;
    cam.position.set(c.x + shake, CAMERA.height + c.rise - push * .45, CAMERA.behind - push);
    cam.rotation.set(-CAMERA.pitch * Math.PI / 180, 0, 0);
    cam.updateProjectionMatrix();
    this.far.position.x = c.x;
    this.sky.position.set(c.x, 0, 0);

    // Railbed scrolls by whole sleepers; side props are hashed per 7 m slot so they never pop.
    this.rail.position.z = 14 - (d % RAIL_PERIOD);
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
        if (o.kind === 'trolley' || o.kind === 'stack') {
          // A soft contact shadow just above the rail heads grounds the big props on the track.
          const sk = 'shade' + Math.round(o.length * 2), sp = this.pool(sk, () => contactShadow(o.length)), shade = this.take(sp, o.id, shadowMat);
          seen.add(sk + ':' + o.id);
          shade.renderOrder = -1;
          shade.position.set(laneX(o.lane), 0, z(near));
        }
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
        // Shell Magnet pulls nearby shells into the runner.
        if (s.magnet > 0 && sh.at - d < 18) { const t = 1 - (sh.at - d) / 18; x += (s.x - x) * t * t; y += (s.y + .8 - y) * t * t; }
        // Shells rock to face the runner rather than spinning edge-on, so the fan always reads and glints.
        e.set(0, Math.sin(s.time * 3.2 + sh.id * .7) * .75, 0); q.setFromEuler(e); v.set(x, y + Math.sin(s.time * 4 + sh.id) * .06, zz);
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
  /** Free every GPU buffer this world created: pooled props, track, sky, backdrop, runner, crab, shells and shadows. */
  dispose() {
    const geometries = new Set<BufferGeometry>(), materials = new Set<Material>();
    for (const p of this.pools.values()) geometries.add(p.geo);
    for (const side of this.sideGeos) for (const g of side) geometries.add(g);
    this.scene.traverse(o => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      geometries.add(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materials.add(mat);
    });
    this.shells.dispose();
    for (const g of geometries) g.dispose();
    // Shared materials recompile on next use; disposing them releases their programs with this world.
    for (const mat of materials) mat.dispose();
    this.pools.clear();
  }
}
export const TRAM_LENGTH = CAR_LENGTH;

/** A dark, soft-edged footprint under a prop `length` long (near edge at z = 0). */
function contactShadow(length: number) {
  const w = LANE_WIDTH * .86 + .5;
  return new PlaneGeometry(w, length + .8).rotateX(-Math.PI / 2).translate(0, .41, -length / 2);
}

/** Critically damped spring toward a target (Unity-style SmoothDamp). Returns [value, velocity]. */
function smoothDamp(value: number, target: number, velocity: number, smooth: number, dt: number): [number, number] {
  if (dt <= 0) return [value, velocity];
  const omega = 2 / smooth, x = omega * dt, exp = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
  const change = value - target, temp = (velocity + omega * change) * dt;
  return [target + (change + temp) * exp, (velocity - omega * temp) * exp];
}
