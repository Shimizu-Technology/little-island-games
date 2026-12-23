/**
 * p2.11 (issue #195), Reduce Motion at runtime (spec: Controls and access). Whole flights through the board's own
 * frame (play/frame.ts) and the real forest: under Reduce Motion nothing in the forest moves while the flight stands
 * still (no wobble, no leaf or cloud burst, no drifting decoration, cloud, weather or bob), no burst ever shows, the
 * rider never blinks and protection is a steady outline; the flying and the moving trees are kept. Turning it on or
 * off in the middle of a flight changes none of the rules.
 *
 * Covered elsewhere and not repeated here: the count's place and its still number (tests/flight-play-board.test.tsx),
 * wind as the still arrow in the HUD's slot (tests/flight-worlds-play.test.ts, #381), and the effects' own rules
 * (tests/flight-effects.test.ts).
 */
import { readFileSync } from 'node:fs';
import { InstancedMesh, Vector3, type Mesh, type Object3D } from 'three';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { decodeSteps } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { flightLevel, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { DT } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { drawFlightFrame } from '../src/arcade/games/fruit-bat-flight/play/frame';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { createEmptyEffectsSlot } from '../src/arcade/games/fruit-bat-flight/three/effects';
import { buildTavi, CHEER_SECONDS, poseTavi, TAVI_SIZE } from '../src/arcade/games/fruit-bat-flight/three/tavi';
import { createMaterials } from '../src/arcade/kit3d/paint';
import type { Atmosphere } from '../src/atmosphere/palette';
import type { FlightProofs } from '../scripts/arcade/prove-flight';
import { restoreRideSwitch } from './helpers/ride-switch';

// Reduce Motion over the glider era's rider: the ride's switch is emptied for this file (tests/helpers/ride-switch.ts;
// it ships on since #464, and tests/flight-ride.test.ts holds the ride itself).
vi.mock('../src/arcade/games/fruit-bat-flight/play/switch', async importOriginal =>
  (await import('./helpers/ride-switch')).emptyRideSwitch(await importOriginal()));
afterAll(restoreRideSwitch);

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const proofs: FlightProofs = JSON.parse(readFileSync(new URL('./fixtures/flight-proofs.json', import.meta.url), 'utf8'));
const FRAME = 1 / 60;
const W = 390, H = 844;
/** A sky with drifting weather, so there is weather to keep still. */
const SKY: Atmosphere = { timeOfDay: 'day', weather: 'leaves' } as Atmosphere;

/**
 * Everything shown under `root` this frame, as numbers: each shown object's place, and each instance's place and
 * colour. `local`: each object's place within its parent (a pose) rather than on the screen. Objects under `skip`
 * are left out.
 */
function picture(root: Object3D, o: { local?: boolean; skip?: string } = {}): string {
  root.updateMatrixWorld(true);
  const out: string[] = [];
  const shown = (o: Object3D): boolean => o.visible && (o === root || !o.parent || shown(o.parent));
  root.traverse((obj) => {
    if (!shown(obj)) return;
    const path: string[] = [];
    for (let p: Object3D | null = obj; p && p !== root.parent; p = p.parent) path.push(p.name || p.type);
    if (o.skip && path.includes(o.skip)) return;
    const row = [path.slice(0, 4).join('<'), ...(o.local ? obj.matrix : obj.matrixWorld).elements.map((e) => e.toFixed(5))];
    if (obj instanceof InstancedMesh) {
      row.push(`n${obj.count}`, ...Array.from(obj.instanceMatrix.array.subarray(0, obj.count * 16), (e) => e.toFixed(5)));
      if (obj.instanceColor) row.push(...Array.from(obj.instanceColor.array.subarray(0, obj.count * 3), (e) => e.toFixed(4)));
    }
    const mat = (obj as Mesh).material as { opacity?: number } | undefined;
    if (mat && !Array.isArray(mat) && typeof mat.opacity === 'number') row.push(`a${mat.opacity.toFixed(4)}`);
    out.push(row.join(','));
  });
  // The rider's blink hides the root itself.
  return `${root.visible}\n${out.join('\n')}`;
}

/** Seconds a still waits before it is checked: the hit's wobble (0.7 s), a lost fruit's fade and the Islander's ease into the hover are over. */
const SETTLE = 1;
type Seen = { stills: number; stillFrames: number; movedWhileStill: number; flyFrames: number; treesMoved: number; outlined: number; blinked: number; bursts: number; hits: number; riderOff: number; taviPosed: number; taviSpedUp: number };
/**
 * A child who looks for a while at each "Tap to fly", then taps (so hits trees and hovers in their openings,
 * protected for a while after), until out of hearts or `frames` frames. The same frames are drawn in a second
 * forest with no effects at all: wherever the rider differs between the two, the effects moved it (a wobble or
 * a blink).
 */
function fly(level: FlightLevel, reduced: boolean, frames = 60 * 120): Seen {
  const run = new FlightRun(level, 0, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  const stage = new FlightStage({ world: level.world, look: defaultLook, atmosphere: SKY });
  const bare = new FlightStage({ world: level.world, look: defaultLook, atmosphere: SKY, effects: createEmptyEffectsSlot });
  const seen: Seen = { stills: 0, stillFrames: 0, movedWhileStill: 0, flyFrames: 0, treesMoved: 0, outlined: 0, blinked: 0, bursts: 0, hits: 0, riderOff: 0, taviPosed: 0, taviSpedUp: 0 };
  const effects = stage.world.effects.root;
  const tavi = stage.world.scene.getObjectByName('flight-tavi')!;
  let last = '', lastPose = '', still = 0, lastHits = 0, taviStep = Infinity;
  const taviAt = new Vector3(), taviWas = new Vector3();
  for (let i = 0; i < frames && !run.result(); i++) {
    if (!run.moving && (still += FRAME) > SETTLE + 0.5) {
      run.tap();
      still = 0;
      seen.stills++;
    }
    const wasStill = !run.moving;
    drawFlightFrame(run, stage, FRAME, W, H, reduced, SKY);
    bare.update(run.view(), FRAME, W, H, reduced, SKY, run.moments, run.cheers, run.tailwind());
    // Tavi flies aside to his spot (spec: Tavi) and keeps flying there: his place may still ease in, but never his pose.
    const now = picture(stage.world.scene, { skip: 'flight-tavi' });
    const pose = [...tavi.children].map((c) => picture(c, { local: true })).join('\n');
    tavi.getWorldPosition(taviAt);
    if (wasStill && !run.moving) {
      if (still > SETTLE) {
        seen.stillFrames++;
        if (pose !== lastPose) seen.taviPosed++;
        // Easing in, ever slower: never a bob or a loop.
        const step = taviAt.distanceTo(taviWas);
        if (step > taviStep + 1e-6) seen.taviSpedUp++;
        taviStep = step;
        if (now !== last) seen.movedWhileStill++;
      }
    } else {
      still = 0;
      taviStep = Infinity;
      if (run.state.phase === 'fly') {
        seen.flyFrames++;
        if (now !== last) seen.treesMoved++;
      }
    }
    last = now;
    lastPose = pose;
    taviWas.copy(taviAt);
    if (run.state.lives.hit > lastHits) seen.hits++;
    lastHits = run.state.lives.hit;
    // Bursts, the outline and the blink, as drawn; and the rider against the forest with no effects.
    effects.traverse((o) => {
      if (o.name.startsWith('flight-effects.') && o.name !== 'flight-effects.outline' && o.visible && (o as InstancedMesh).count > 0) seen.bursts++;
    });
    if (effects.getObjectByName('flight-effects.outline')!.visible) seen.outlined++;
    if (!stage.world.rider.root.visible) seen.blinked++;
    if (picture(stage.world.rider.root) !== picture(bare.world.rider.root)) seen.riderOff++;
  }
  stage.dispose();
  bare.dispose();
  return seen;
}

describe('Reduce Motion in a whole flight', () => {
  it.each([['w1-1'], ['w4-8'], ['w6-8']] as const)('%s: nothing moves once the flight stands still, no burst, wobble or blink, a steady outline; the trees still fly', (id) => {
    const level = flightLevel(id)!;
    const on = fly(level, true);
    console.log(`${id} with Reduce Motion:`, on);
    expect(on.hits).toBeGreaterThanOrEqual(2);
    expect(on.stillFrames).toBeGreaterThan(60);
    expect(on.movedWhileStill).toBe(0);
    expect(on.taviPosed).toBe(0);
    expect(on.taviSpedUp).toBe(0);
    expect(on.bursts).toBe(0);
    expect(on.blinked).toBe(0);
    expect(on.riderOff).toBe(0);
    expect(on.outlined).toBeGreaterThan(10);
    // The flying and the moving trees are kept: every flying frame draws a new picture.
    expect(on.flyFrames).toBeGreaterThan(100);
    expect(on.treesMoved).toBe(on.flyFrames);
  });

  it('goes red without Reduce Motion: the forest moves while still, bursts show, the rider wobbles and blinks', () => {
    const off = fly(flightLevel('w4-8')!, false);
    expect(off.movedWhileStill).toBeGreaterThan(0);
    expect(off.taviPosed).toBeGreaterThan(0);
    expect(off.bursts).toBeGreaterThan(0);
    expect(off.blinked).toBeGreaterThan(0);
    expect(off.riderOff).toBeGreaterThan(0);
    expect(off.outlined).toBe(0);
  });
});

// p2.11 (#195) review N-1: a cheer (every 10 trees, a level's last tree, an Endless best) is past what a whole flight above reaches.
describe("Tavi's cheer under Reduce Motion", () => {
  /** Tavi's pose through one whole cheer, frame by frame: his size, his roll and his wings. */
  function cheer(reduced: boolean) {
    const materials = createMaterials({ curved: false });
    const rig = buildTavi(materials);
    const poses = new Set<string>(), sizes = new Set<number>();
    for (let t = 0; t <= CHEER_SECONDS + 0.1; t += FRAME) {
      poseTavi(rig, 10 + t, false, reduced, t);
      sizes.add(Number(rig.root.scale.x.toFixed(6)));
      poses.add([rig.root.scale.x, rig.body.rotation.x, rig.nearWing.rotation.x, rig.farWing.rotation.x].map((n) => n.toFixed(6)).join(' '));
    }
    materials.dispose();
    return { poses, sizes };
  }

  it('spreads his wings wide and holds them, and neither grows nor rolls: one still pose through the cheer, then his own', () => {
    const { poses, sizes } = cheer(true);
    expect([...sizes]).toEqual([Number(TAVI_SIZE.toFixed(6))]);
    // The cheer's held wings, then (past CHEER_SECONDS) his steady ones: two poses, never a motion.
    expect(poses.size).toBe(2);
  });

  it('goes red without Reduce Motion: he swells and rolls through the cheer', () => {
    const { poses, sizes } = cheer(false);
    expect(Math.max(...sizes)).toBeGreaterThan(TAVI_SIZE * 1.05);
    expect(poses.size).toBeGreaterThan(30);
  });
});

describe('turning Reduce Motion on or off in the middle of a flight', () => {
  it.each([['w1-1'], ['w3-8'], ['w4-8'], ['w6-8']] as const)('%s: changes none of the rules, frame for frame, through a proved clear', (id) => {
    const level = flightLevel(id)!;
    const flights = [false, true].map((toggles) => {
      const run = new FlightRun(level, 0, false);
      run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
      const stage = new FlightStage({ world: level.world, look: defaultLook, atmosphere: SKY });
      const steps = decodeSteps(proofs.levels[level.id][String(run.seed)].clear.off).filter((s) => s.input === 'tap');
      const states: string[] = [];
      let k = 0;
      for (let f = 0; f < 40_000 && !run.result(); f++) {
        while (k < steps.length && steps[k].time <= run.state.time) {
          run.tap();
          k++;
        }
        const ticks = k < steps.length ? Math.max(1, Math.min(4, steps[k].time - run.state.time)) : 4;
        // Turned on and off every half second of frames, or never.
        drawFlightFrame(run, stage, ticks * DT, W, H, toggles && Math.floor(f / 30) % 2 === 1, SKY);
        states.push(JSON.stringify(run.state));
      }
      stage.dispose();
      return { states, result: run.result() };
    });
    expect(flights[0].result?.outcome).toBe('cleared');
    expect(flights[1].states.length).toBe(flights[0].states.length);
    expect(flights[1].states).toEqual(flights[0].states);
    expect(flights[1].result).toEqual(flights[0].result);
  });
});
