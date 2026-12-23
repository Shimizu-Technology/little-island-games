/**
 * Amendment 2 (#461), the switch-off proof: with `RIDE_LOOK` emptied (tests/helpers/ride-switch.ts), every stage draws
 * today's Islander under the woven glider with Tavi alongside, exactly as before the ride existed. The app ships it on
 * since the look checkpoint (#464; pinned in tests/flight-ride-switch.test.ts); tests/flight-ride.test.ts holds it on.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import type { Mesh } from 'three';
import { defaultLook } from '../src/islander/look';
import { createMaterials } from '../src/arcade/kit3d/paint';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { RIDE_LOOK } from '../src/arcade/games/fruit-bat-flight/play/switch';
import { buildFlightRider, createFlightEffectsSlot, FlightWorld } from '../src/arcade/games/fruit-bat-flight/three';
import { flightGlider } from '../src/arcade/games/fruit-bat-flight/three/gliders';
import { createRingsSlot } from '../src/arcade/games/fruit-bat-flight/three/rings';
import { createTaviSlot } from '../src/arcade/games/fruit-bat-flight/three/tavi';
import { wantsTap } from './helpers/flight';
import { restoreRideSwitch } from './helpers/ride-switch';

vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal =>
  (await import('./helpers/ride-switch')).emptyRideSwitch(await importOriginal()));
afterAll(restoreRideSwitch);
vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;

/** Every mesh's name, triangle count and world matrix under `root`, in order. */
function drawn(root: import('three').Object3D) {
  const out: (string | number)[] = [];
  root.traverse(o => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.getAttribute('position'), index = m.geometry.getIndex();
    out.push(o.parent?.name ?? '', (index ? index.count : pos.count) / 3, ...m.matrixWorld.elements.map(v => +v.toFixed(9)));
  });
  return out;
}

describe('the ride switched off', () => {
  it('is off in every mode', () => expect(RIDE_LOOK.size).toBe(0));

  it('builds the glider for a level, for Endless and for Number Canopy', () => {
    for (const options of [{ world: 'w1' as const }, { world: 'w1' as const, scenery: ['w1', 'w2'] as const }, { world: 'w1' as const, rings: createRingsSlot }]) {
      const stage = new FlightStage({ ...options, look: defaultLook });
      expect(stage.world.ride).toBeNull();
      expect(stage.world.riderSoftParts).toBeNull();
      expect(stage.world.rider.root.name).toBe('flight-rider');
      stage.dispose();
    }
  });

  it("draws today's glider, Tavi alongside, frame for frame as a world built the way it was before the ride", () => {
    for (const outfit of ['island', 'starlight'] as const) {
      const design = flightGlider(outfit);
      const stage = new FlightStage({ world: 'w1', look: defaultLook, gliderDesign: design });
      // How FlightStage built its world before amendment 2.
      const before = new FlightWorld('w1', defaultLook, { effects: createFlightEffectsSlot, companion: createTaviSlot, gliderDesign: design });
      expect(stage.world.ride).toBeNull();
      expect(stage.world.riderSoftParts).toBeNull();
      expect(stage.world.rider.root.name).toBe('flight-rider');
      const run = new FlightRun(flightLevel('w1-1')!, 3, false);
      run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
      // The same frames in: the stage's own frame for both.
      let last: [Parameters<FlightWorld['update']>[0], number] | null = null;
      const update = stage.world.update.bind(stage.world);
      stage.world.update = (frame, dt = FRAME) => {
        last = [frame, dt];
        update(frame, dt);
      };
      for (let i = 0; i < 60 * 12 && !run.result(); i++) {
        const phase = run.state.phase;
        if (phase === 'start' || phase === 'hover' || (phase === 'fly' && wantsTap(run.view()))) run.tap();
        run.step(FRAME);
        stage.update(run.view(), FRAME, 390, 844, false, undefined, run.moments, run.cheers);
        before.update(...last!);
        if (i % 30) continue;
        expect(drawn(stage.world.rider.root)).toEqual(drawn(before.rider.root));
        expect(drawn(stage.world.companion.root)).toEqual(drawn(before.companion.root));
        expect(stage.world.measureFrameStats()).toEqual(before.measureFrameStats());
      }
      stage.dispose();
      before.dispose();
    }
  });

  it('builds the same glider rider it always built', () => {
    const materials = createMaterials({ curved: false });
    const world = new FlightWorld('w1', defaultLook, { gliderDesign: flightGlider('sunhat') });
    const rig = buildFlightRider(defaultLook, materials, flightGlider('sunhat'));
    const count = (root: import('three').Object3D) => {
      let n = 0;
      root.traverse(o => {
        if ((o as Mesh).isMesh) n++;
      });
      return n;
    };
    expect(world.ride).toBeNull();
    expect(count(world.rider.root)).toBe(count(rig.root));
    rig.dispose();
    materials.dispose();
    world.dispose();
  });
});
