/**
 * p2.04 (issue #188, review S2): the forest as drawn stands still while the flight is frozen. Paused,
 * "Tap to fly" and the 3, 2, 1 count draw the same frame however many frames pass: no cloud drifts,
 * no fruit bobs, no wind streak runs. Before the first tap the hover keeps its gentle motion.
 */
import { describe, expect, it, vi } from 'vitest';
import type { InstancedMesh, Object3D } from 'three';
import { defaultLook } from '../src/islander/look';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import type { FlightView } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;
const quiet = { onHud: () => {}, onSound: () => {}, onEnd: () => {} };
/** A wind blowing in the frame, so its streaks are drawn and would run if time moved. */
const windy = (v: FlightView): FlightView => ({ ...v, wind: { dir: 1, state: 'blowing', seconds: 2 } } as FlightView);

/** Everything the forest would show: every object's place and every instance's matrix and colour. */
function picture(root: Object3D) {
  root.updateMatrixWorld(true);
  const out: number[] = [];
  root.traverse((o) => {
    out.push(o.visible ? 1 : 0, ...o.matrixWorld.elements);
    const mesh = o as InstancedMesh;
    if (mesh.isInstancedMesh) {
      out.push(mesh.count, ...mesh.instanceMatrix.array.slice(0, mesh.count * 16));
      if (mesh.instanceColor) out.push(...mesh.instanceColor.array.slice(0, mesh.count * 3));
    }
  });
  return out;
}
/** The named batch's drawn instances (clouds, fruit, wind streaks). */
const batch = (stage: FlightStage, name: string) => {
  const b = (stage.world as unknown as Record<string, { mesh: InstancedMesh } | { lit: { mesh: InstancedMesh } }>)[name];
  const mesh = 'mesh' in b ? b.mesh : b.lit.mesh;
  return [mesh.count, ...mesh.instanceMatrix.array.slice(0, mesh.count * 16)];
};

describe('the forest while the flight is frozen', () => {
  it('draws the same frame through "Tap to fly" and the 3, 2, 1 count, clouds, fruit and wind streaks included', () => {
    const stage = new FlightStage({ world: 'w1', look: defaultLook }),
      run = new FlightRun(W11, 0, false);
    run.configure({ active: true, helper: false, ...quiet });
    const draw = (dt: number) => {
      run.step(dt);
      stage.update(windy(run.view()), dt, 390, 844, false);
    };
    run.tap();
    for (let i = 0; i < 90; i++) draw(FRAME);
    expect(run.state.phase).toBe('fly');
    // Pause: the board's frames pass 0.
    run.configure({ active: false, helper: false, ...quiet });
    draw(0);
    expect(run.state.phase).toBe('paused');
    const still = picture(stage.world.scene);
    const parts = ['cloudsA', 'cloudsB', 'goldenFruit', 'windStreaks'].map((n) => batch(stage, n));
    expect(batch(stage, 'windStreaks')[0]).toBeGreaterThan(0);
    // Back from Pause: "Tap to fly", with the GL surface drawing real frames again.
    run.configure({ active: true, helper: false, ...quiet });
    for (let i = 0; i < 60; i++) {
      draw(FRAME);
      expect(run.state.phase).toBe('ready');
      expect(picture(stage.world.scene)).toEqual(still);
    }
    // The tap starts the count; nothing moves through it either.
    run.tap();
    draw(FRAME);
    let counted = 0;
    while (run.state.phase === 'count') {
      expect(['cloudsA', 'cloudsB', 'goldenFruit', 'windStreaks'].map((n) => batch(stage, n))).toEqual(parts);
      expect(picture(stage.world.scene)).toEqual(still);
      draw(FRAME);
      counted++;
    }
    expect(counted).toBeGreaterThan(60);
    // Then the flight carries on, and the forest with it.
    expect(run.state.phase).toBe('fly');
    for (let i = 0; i < 10; i++) draw(FRAME);
    expect(batch(stage, 'cloudsA')).not.toEqual(parts[0]);
    expect(picture(stage.world.scene)).not.toEqual(still);
    stage.dispose();
  });

  it('keeps the gentle motion of the hover before the first tap', () => {
    const stage = new FlightStage({ world: 'w1', look: defaultLook }),
      run = new FlightRun(W11, 0, false);
    run.configure({ active: true, helper: false, ...quiet });
    run.step(FRAME);
    stage.update(windy(run.view()), FRAME, 390, 844, false);
    const first = batch(stage, 'cloudsA');
    for (let i = 0; i < 30; i++) {
      run.step(FRAME);
      stage.update(windy(run.view()), FRAME, 390, 844, false);
    }
    expect(run.state.phase).toBe('start');
    expect(batch(stage, 'cloudsA')).not.toEqual(first);
    stage.dispose();
  });
});
