import { afterEach, describe, expect, it, vi } from 'vitest';
import { Box3, BufferGeometry, Group, Matrix4, Quaternion, Vector3, type InstancedMesh, type Material, type Mesh, type Object3D } from 'three';
import { defaultLook } from '../src/islander/look';
import {
  FLIGHT_LOOKS,
  FlightWorld,
  HOVER_SETTLE_SECONDS,
  LIFT_PITCH_UP_DEG,
  NUNU_FOREST_SCENERY,
  SUNSET_FOREST_LOOK,
  TRAIL_FADE_SECONDS,
  WORLD_H,
  nunuTrunkGeometry,
  type FlightCompanionExtra,
  type FlightEffectsExtra,
  type FlightFruitData,
  type FlightRingsExtra,
  type FlightSceneFrame,
  type FlightSlot,
  type FlightSlotContext,
  type FlightWindData,
} from '../src/arcade/games/fruit-bat-flight/three';
import { DEFAULT_GLIDER_DESIGN } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import type { FlightRiderRig } from '../src/arcade/games/fruit-bat-flight/three/ride';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

type Batch = { mesh: InstancedMesh };
type Internals = {
  trunks: { lit: Batch; ink: Batch }[];
  goldenFruit: { lit: Batch };
  trailFruit: { lit: Batch };
  windStreaks: Batch;
  weatherLeaves: Batch;
  weatherSnow: Batch;
  weatherRain: Batch;
  weatherFireflies: Batch;
};
const internals = (w: FlightWorld) => w as unknown as Internals;

const W = 390;
const H = 844;
const DT = 1 / 60;
const ISLANDER_X = 3;

function frame(over: Partial<FlightSceneFrame> & { clock: number }): FlightSceneFrame {
  return {
    islander: { x: ISLANDER_X, y: 0.5, secondsSinceLift: 0.3, hovering: false },
    trees: [],
    fruit: [],
    width: W,
    height: H,
    reducedMotion: false,
    ...over,
  };
}

const m4 = new Matrix4();
const pos = new Vector3();
const quat = new Quaternion();
const scl = new Vector3();

function instances(mesh: InstancedMesh): { x: number; y: number; z: number; sx: number; sy: number; matrix: Matrix4 }[] {
  const out: { x: number; y: number; z: number; sx: number; sy: number; matrix: Matrix4 }[] = [];
  if (!mesh.visible) return out;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m4);
    m4.decompose(pos, quat, scl);
    out.push({ x: pos.x, y: pos.y, z: pos.z, sx: scl.x, sy: scl.y, matrix: m4.clone() });
  }
  return out;
}

// One test swaps a stand-in in for Moonlit Palms; the real look comes back after every test.
const MOONLIT_PALMS = FLIGHT_LOOKS.w2;
afterEach(() => {
  (FLIGHT_LOOKS as Record<string, unknown>).w2 = MOONLIT_PALMS;
});

describe('FlightWorld motion', () => {
  it('fades a broken trail over about 0.4 s and then stops drawing it, while the rules keep sending fading: true', () => {
    const world = new FlightWorld('w1', defaultLook);
    const fruit: FlightFruitData[] = [
      { x: ISLANDER_X + 0.2, y: 0.5, kind: 'trail' },
      { x: ISLANDER_X + 0.25, y: 0.5, kind: 'trail' },
    ];
    world.update(frame({ clock: 1, fruit }), DT);
    expect(internals(world).trailFruit.lit.mesh.count).toBe(2);
    const fading = fruit.map(f => ({ ...f, fading: true }));
    const scales: number[] = [];
    for (let i = 0; i <= 60; i++) {
      const clock = 1 + DT + i * DT;
      world.update(frame({ clock, fruit: fading }), DT);
      const shown = instances(internals(world).trailFruit.lit.mesh);
      scales.push(shown.length ? shown[0].sx : 0);
      if (i * DT > TRAIL_FADE_SECONDS + 0.02) expect(shown.length, `still drawn ${(i * DT).toFixed(2)} s into the fade`).toBe(0);
    }
    // It shrinks smoothly, never grows back, and is half gone around the middle of the fade.
    for (let i = 1; i < scales.length; i++) expect(scales[i]).toBeLessThanOrEqual(scales[i - 1] + 1e-9);
    expect(scales[0]).toBeGreaterThan(0.95);
    const mid = scales[Math.round(TRAIL_FADE_SECONDS / 2 / DT)];
    expect(mid).toBeGreaterThan(0.25);
    expect(mid).toBeLessThan(0.75);
    world.dispose();
  });

  it('fades the same fruit again on a new try, with the clock still running', () => {
    const world = new FlightWorld('w1', defaultLook);
    const whole: FlightFruitData = { x: ISLANDER_X + 0.2, y: 0.5, kind: 'trail' };
    const drawn = () => instances(internals(world).trailFruit.lit.mesh);
    for (const start of [1, 4]) {
      world.update(frame({ clock: start, fruit: [whole] }), DT);
      expect(drawn()[0].sx, `whole at ${start}`).toBeCloseTo(1, 6);
      world.update(frame({ clock: start + DT, fruit: [{ ...whole, fading: true }] }), DT);
      expect(drawn()[0]?.sx ?? 0, `fade begins at ${start}`).toBeGreaterThan(0.9);
      world.update(frame({ clock: start + DT + TRAIL_FADE_SECONDS + 0.05, fruit: [{ ...whole, fading: true }] }), DT);
      expect(drawn(), `gone after ${start}`).toHaveLength(0);
    }
    world.dispose();
  });

  it('bobs each fruit from its own x, so nothing moves when another fruit leaves the list', () => {
    const world = new FlightWorld('w1', defaultLook);
    const all: FlightFruitData[] = [
      { x: ISLANDER_X + 0.1, y: 0.4, kind: 'golden' },
      { x: ISLANDER_X + 0.3, y: 0.5, kind: 'golden' },
      { x: ISLANDER_X + 0.5, y: 0.6, kind: 'golden' },
    ];
    world.update(frame({ clock: 2.37, fruit: all }), DT);
    const before = instances(internals(world).goldenFruit.lit.mesh).slice(1);
    world.update(frame({ clock: 2.37, fruit: all.slice(1) }), DT);
    const after = instances(internals(world).goldenFruit.lit.mesh);
    expect(after.length).toBe(2);
    for (let i = 0; i < 2; i++) {
      expect(after[i].x).toBeCloseTo(before[i].x, 6);
      expect(after[i].y).toBeCloseTo(before[i].y, 6);
      expect(after[i].matrix.equals(before[i].matrix)).toBe(true);
    }
    // Different fruit are not in lockstep.
    expect(Math.abs(after[0].y - 0.5 * WORLD_H - (after[1].y - 0.6 * WORLD_H))).toBeGreaterThan(1e-3);
    world.dispose();
  });

  it('never teleports a wind streak: a running offset moves them, extra streaks fade in, and none covers the glider', () => {
    const world = new FlightWorld('w1', defaultLook);
    const w = internals(world);
    let prev: ReturnType<typeof instances> = [];
    let maxDy = 0;
    let extrasSeen = 0;
    const spanY = WORLD_H + 1.6;
    for (let i = 0; i < 150; i++) {
      const wind: FlightWindData = { direction: 1, state: i < 60 ? 'coming' : 'blowing', secondsRemaining: 2 };
      world.update(frame({ clock: 1 + i * DT, wind }), DT);
      const now = instances(w.windStreaks.mesh);
      // The first twelve keep their order, so the same index is the same streak.
      const shared = Math.min(12, prev.length, now.length);
      for (let k = 0; k < shared; k++) {
        expect(now[k].x, `streak ${k} jumped sideways at frame ${i}`).toBeCloseTo(prev[k].x, 6);
        let dy = now[k].y - prev[k].y;
        if (dy < -spanY / 2) dy += spanY;
        expect(dy, `streak ${k} moved the wrong way at frame ${i}`).toBeGreaterThanOrEqual(-1e-6);
        maxDy = Math.max(maxDy, dy);
      }
      if (i === 59) expect(now.length).toBe(12);
      if (now.length > 12 && extrasSeen === 0) {
        // Extra streaks appear small and grow in.
        for (let k = 12; k < now.length; k++) expect(Math.abs(now[k].sy)).toBeLessThan(0.35);
        extrasSeen = now.length - 12;
      }
      // Never over the glider.
      const rider = new Box3().setFromObject(world.rider.root);
      const g = w.windStreaks.mesh.geometry;
      g.computeBoundingBox();
      for (const s of now) {
        const b = g.boundingBox!.clone().applyMatrix4(s.matrix);
        const overlaps = b.max.x > rider.min.x && b.min.x < rider.max.x && b.max.y > rider.min.y && b.min.y < rider.max.y;
        expect(overlaps, `streak over the glider at frame ${i}`).toBe(false);
      }
      prev = now;
    }
    expect(extrasSeen).toBeGreaterThan(0);
    // Blowing at 8.2 units/s is at most 0.14 units a frame: no jump anywhere.
    expect(maxDy).toBeLessThan(0.16);
    world.dispose();
  });

  it('draws no wind in the forest under Reduce Motion (the HUD shows its still arrow, play/StillCue.tsx) and removes drifting leaves, rain and snow (fireflies stay still in the forest)', () => {
    const wind: FlightWindData = { direction: -1, state: 'blowing', secondsRemaining: 2 };
    for (const weather of ['leaves', 'rain', 'snow'] as const) {
      const world = new FlightWorld('w1', defaultLook, { atmosphere: { timeOfDay: 'day', weather } });
      const w = internals(world);
      world.update(frame({ clock: 1, wind }), DT);
      const batch = weather === 'leaves' ? w.weatherLeaves : weather === 'rain' ? w.weatherRain : w.weatherSnow;
      expect(batch.mesh.count, `${weather} with motion`).toBeGreaterThan(0);
      world.update(frame({ clock: 1 + DT, wind, reducedMotion: true }), DT);
      expect(batch.mesh.count, `${weather} under Reduce Motion`).toBe(0);
      expect(batch.mesh.visible).toBe(false);
      expect(w.windStreaks.mesh.count).toBe(0);
      // No still arrow or any other wind shape anywhere in the forest.
      world.scene.traverse((o) => { if (/^wind|^tailwind/.test(o.name)) expect((o as unknown as { count?: number }).count ?? 0, o.name).toBe(0); });
      world.dispose();
    }
    const world = new FlightWorld('w1', defaultLook, { atmosphere: { timeOfDay: 'night', weather: 'fireflies' } });
    const ff = internals(world).weatherFireflies.mesh;
    world.update(frame({ clock: 1, reducedMotion: true }), DT);
    const a = instances(ff);
    world.update(
      frame({ clock: 3.7, reducedMotion: true, islander: { x: ISLANDER_X + 0.02, y: 0.5, secondsSinceLift: 0.3, hovering: false } }),
      DT,
    );
    const b = instances(ff);
    expect(a.length).toBeGreaterThan(0);
    // Same place in the forest at a later time with the camera moved: still, and scrolling with the world.
    let same = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i].x - b[i].x) < 1e-4 && Math.abs(a[i].y - b[i].y) < 1e-4) same++;
    expect(same).toBeGreaterThanOrEqual(a.length - 2);
    world.dispose();
  });

  it('eases the nose level over a few frames when hover starts, and eases take-off instead of snapping', () => {
    const world = new FlightWorld('w1', defaultLook);
    let clock = 1;
    const step = (secondsSinceLift: number, hovering: boolean) => {
      clock += DT;
      world.update(frame({ clock, islander: { x: ISLANDER_X, y: 0.5, secondsSinceLift, hovering } }), DT);
      return { nose: world.noseAngleDeg, y: world.riderPlacementNow.worldY };
    };
    // Diving hard, then hover starts.
    let s = 0;
    let last = step(s, false);
    for (let i = 0; i < 60; i++) last = step((s += DT), false);
    expect(last.nose).toBeLessThan(-20);
    let worstStep = 0;
    let settledAt = -1;
    for (let i = 1; i <= 30; i++) {
      const now = step(s, true);
      worstStep = Math.max(worstStep, Math.abs(now.nose - last.nose));
      if (settledAt < 0 && Math.abs(now.nose) < 0.01) settledAt = i * DT;
      last = now;
    }
    expect(worstStep, 'largest nose change in one frame as hover starts').toBeLessThan(8);
    expect(settledAt).toBeGreaterThan(0.05);
    expect(settledAt).toBeLessThanOrEqual(HOVER_SETTLE_SECONDS + 0.04);

    // Hover ends without a fresh tap (the lift is already old): the nose blends, and the bob fades.
    worstStep = 0;
    let worstDy = 0;
    for (let i = 0; i < 30; i++) {
      const now = step(0.9 + i * DT, false);
      worstStep = Math.max(worstStep, Math.abs(now.nose - last.nose));
      worstDy = Math.max(worstDy, Math.abs(now.y - last.y));
      last = now;
    }
    expect(worstStep, 'largest nose change in one frame leaving hover').toBeLessThan(8);
    expect(worstDy, 'largest drawn height change in one frame leaving hover').toBeLessThan(0.03);

    // Hover, then a fresh tap: rises along the lift curve from level, no jump, nose up by 0.1 s.
    for (let i = 0; i < 40; i++) last = step(0, true);
    expect(last.nose).toBeCloseTo(0, 3);
    worstStep = 0;
    for (let i = 0; i <= 6; i++) {
      const now = step(i * DT, false);
      worstStep = Math.max(worstStep, Math.abs(now.nose - last.nose));
      last = now;
    }
    expect(last.nose).toBeCloseTo(LIFT_PITCH_UP_DEG, 0);
    expect(worstStep).toBeLessThan(LIFT_PITCH_UP_DEG * 0.4);
    world.dispose();
  });
});

describe('FlightWorld slots and scenery', () => {
  it('gives each slot the whole frame, the view, where the rider is drawn, the step and its own typed field', () => {
    const seen: Record<string, { frame: FlightSceneFrame; width: number; x: number; worldX: number; step: number; extra: unknown }[]> = {
      effects: [],
      rings: [],
    };
    const slot = <E,>(name: string) => (): FlightSlot<E> => ({
      root: new Group(),
      update(ctx: FlightSlotContext<E>) {
        seen[name].push({ frame: ctx.frame, width: ctx.view.width, x: ctx.rider.x, worldX: ctx.rider.worldX, step: ctx.step, extra: ctx.extra });
      },
      dispose() {},
    });
    const world = new FlightWorld('w1', defaultLook, {
      effects: slot<FlightEffectsExtra>('effects'),
      rings: slot<FlightRingsExtra>('rings'),
    });
    const companion: FlightCompanionExtra = { cheer: { clock: 2, reason: 'ten-trees' } };
    const effects: FlightEffectsExtra = {
      hit: { clock: 2, x: ISLANDER_X, y: 0.5, treeX: ISLANDER_X + 0.05 },
      collected: [
        { clock: 2, x: ISLANDER_X, y: 0.5, kind: 'golden', inLine: 3 },
        { clock: 2, x: ISLANDER_X, y: 0.5, kind: 'trail', inLine: 4 },
      ],
    };
    const rings: FlightRingsExtra = { x: ISLANDER_X + 0.6, numbers: [3, 5, 8], heights: [0.3, 0.5, 0.7], chosen: 1 };
    const f = frame({
      clock: 2,
      trees: [{ x: ISLANDER_X + 0.4, width: 0.08, openingY: 0.5, openingHeight: 0.3 }],
      fruit: [{ x: ISLANDER_X + 0.4, y: 0.5, kind: 'golden' }],
      wind: { direction: 1, state: 'blowing', secondsRemaining: 1 },
      companion,
      effects,
      rings,
    });
    world.update(f, 0.5);
    for (const name of ['effects', 'rings'] as const) {
      expect(seen[name]).toHaveLength(1);
      const got = seen[name][0];
      expect(got.frame).toBe(f);
      expect(got.width).toBe(W);
      expect(got.x).toBe(ISLANDER_X);
      expect(got.worldX).toBeCloseTo(world.rider.root.position.x, 9);
      expect(got.step).toBe(0.1);
    }
    expect(seen.effects[0].extra).toBe(effects);
    expect(seen.rings[0].extra).toBe(rings);
    world.update(frame({ clock: 2 + DT }), DT);
    expect(seen.effects[1].extra).toBeUndefined();
    world.dispose();
  });

  it('lets the effects slot wobble and hide the rider for a frame, and poses it afresh the next', () => {
    let rig: FlightRiderRig | undefined;
    let act = true;
    const world = new FlightWorld('w1', defaultLook, {
      effects: (_materials, rider) => {
        rig = rider;
        return {
          root: new Group(),
          update() {
            if (!act) return;
            rider.root.visible = false;
            rider.gliderMount.rotation.x += 0.4;
          },
          dispose() {},
        };
      },
    });
    expect(rig).toBe(world.rider);
    world.update(frame({ clock: 1 }), DT);
    expect(world.rider.root.visible).toBe(false);
    const wobbled = world.rider.gliderMount.rotation.x;
    act = false;
    world.update(frame({ clock: 1 }), DT);
    expect(world.rider.root.visible).toBe(true);
    expect(world.rider.gliderMount.rotation.x).toBeCloseTo(wobbled - 0.4, 6);
    world.dispose();
  });

  it('rebuilds nothing when told the world it already shows, and shares one trunk outline', () => {
    const world = new FlightWorld('w1', defaultLook);
    const w = internals(world);
    const before = w.trunks[0].lit.mesh.geometry;
    world.setWorld('w1');
    expect(w.trunks[0].lit.mesh.geometry).toBe(before);
    expect(w.trunks[0].ink.mesh.geometry).toBe(w.trunks[1].ink.mesh.geometry);
    world.dispose();
  });

  it('takes scenery shapes and colours from the look, and frees the old ones when the world changes mid-flight', () => {
    const built: BufferGeometry[] = [];
    const merged = new Set<BufferGeometry>();
    const trunk = vi.fn((look: typeof SUNSET_FOREST_LOOK, variant: number) => {
      const g = nunuTrunkGeometry(look, variant);
      built.push(g);
      g.addEventListener('dispose', () => merged.add(g));
      return g;
    });
    (FLIGHT_LOOKS as Record<string, unknown>).w2 = {
      ...SUNSET_FOREST_LOOK,
      rim: '#A0E0FF',
      scenery: { ...NUNU_FOREST_SCENERY, trunk },
    };
    const world = new FlightWorld('w1', defaultLook);
    const w = internals(world);
    const old = new Set<BufferGeometry>();
    world.scene.traverse(o => {
      if ((o as Mesh).isMesh) old.add((o as Mesh).geometry);
    });
    const disposed = new Set<BufferGeometry>();
    for (const g of old) g.addEventListener('dispose', () => disposed.add(g));
    const oldTrunk = w.trunks[0].lit.mesh.geometry;

    world.setWorld('w2');
    expect(trunk).toHaveBeenCalledTimes(2);
    // The drawn trunk is the raised forest's fuller one, made from the look's own trunk (merged in, then freed).
    expect(w.trunks[0].lit.mesh.geometry).not.toBe(oldTrunk);
    expect(merged.has(built[0])).toBe(true);
    expect(disposed.has(oldTrunk)).toBe(true);
    const now = new Set<BufferGeometry>();
    world.scene.traverse(o => {
      if ((o as Mesh).isMesh) now.add((o as Mesh).geometry);
    });
    for (const g of old) if (!now.has(g)) expect(disposed.has(g), 'a replaced shape was not freed').toBe(true);
    world.update(frame({ clock: 1, trees: [{ x: ISLANDER_X + 0.3, width: 0.08, openingY: 0.5, openingHeight: 0.3 }] }), DT);
    expect(w.trunks[0].lit.mesh.count + w.trunks[1].lit.mesh.count).toBe(2);
    world.dispose();
  });

  it('leaves nothing behind after ten builds and disposals', () => {
    const live = { geometries: new Set<BufferGeometry>(), materials: new Set<Material>(), instanced: new Set<InstancedMesh>() };
    const watch = (root: Object3D) => {
      root.traverse(o => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        if (!live.geometries.has(m.geometry)) {
          const g = m.geometry;
          live.geometries.add(g);
          g.addEventListener('dispose', () => live.geometries.delete(g));
        }
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
          if (live.materials.has(mat)) continue;
          live.materials.add(mat);
          mat.addEventListener('dispose', () => live.materials.delete(mat));
        }
        const inst = o as InstancedMesh;
        if (inst.isInstancedMesh && !live.instanced.has(inst)) {
          live.instanced.add(inst);
          inst.addEventListener('dispose', () => live.instanced.delete(inst));
        }
      });
    };
    for (let round = 0; round < 10; round++) {
      const world = new FlightWorld('w1', defaultLook, { atmosphere: { timeOfDay: 'day', weather: 'rain' } });
      watch(world.scene);
      world.update(frame({ clock: 1, wind: { direction: 1, state: 'blowing', secondsRemaining: 1 } }), DT);
      world.setAtmosphere({ timeOfDay: 'night', weather: 'snow' });
      watch(world.scene);
      world.setGliderDesign({ ...DEFAULT_GLIDER_DESIGN, weaveLight: '#B4E87A' });
      watch(world.scene);
      world.setWorld('w1');
      watch(world.scene);
      world.update(frame({ clock: 1 + DT }), DT);
      watch(world.scene);
      world.dispose();
      expect(live.geometries.size, `geometries left after round ${round + 1}`).toBe(0);
      expect(live.materials.size, `materials left after round ${round + 1}`).toBe(0);
      expect(live.instanced.size, `instanced meshes left after round ${round + 1}`).toBe(0);
    }
  });
});
