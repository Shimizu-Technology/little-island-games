import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { defaultLook } from '../src/islander/look';
import { buildIslander } from '../src/arcade/kit3d/islander';
import { createMaterials } from '../src/arcade/kit3d/paint';
import {
  createHopSampleScratch,
  directionYaw,
  HOP_DURATION,
  hopArcHeight,
  hopEaseOut,
  ISLANDER_SCALED_HEIGHT,
  poseCrossingIslander,
  sampleHop,
  type HopDirection,
} from '../src/arcade/games/crab-crossing/three/hop';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

describe('Crab Crossing hop easing, arc and Islander facing', () => {
  it('takes 0.15 s and covers more than half the distance in the first 0.05 s', () => {
    expect(HOP_DURATION).toBe(0.15);
    expect(ISLANDER_SCALED_HEIGHT).toBeCloseTo(1.35, 2);

    const at005 = hopEaseOut(0.05 / HOP_DURATION);
    expect(at005).toBeGreaterThan(0.5);
    expect(at005).toBeLessThan(0.75);

    expect(hopEaseOut(0)).toBe(0);
    expect(hopEaseOut(1)).toBe(1);

    // Monotonic ease-out: first third covers more than second third, which covers more than last third.
    const d1 = hopEaseOut(1 / 3) - hopEaseOut(0);
    const d2 = hopEaseOut(2 / 3) - hopEaseOut(1 / 3);
    const d3 = hopEaseOut(1) - hopEaseOut(2 / 3);
    expect(d1).toBeGreaterThan(d2);
    expect(d2).toBeGreaterThan(d3);

    // World coordinates at 0.05 s of a 1-row forward hop (row 2 -> 3), with scratch reuse.
    const scratch = createHopSampleScratch();
    const s = sampleHop(
      {
        fromRow: 2,
        fromCol: 4,
        toRow: 3,
        toCol: 4,
        progress: 0.05 / HOP_DURATION,
        direction: 'forward',
      },
      scratch,
    );
    expect(s).toBe(scratch);
    expect(s.row).toBeGreaterThan(2.5);
    expect(s.worldZ).toBeLessThan(-2.5);
    expect(s.worldY).toBeGreaterThan(0.1);
  });

  it('turns the Islander to face the direction of every hop', () => {
    const materials = createMaterials({ curved: false });
    const rig = buildIslander(defaultLook, { face: true, materials });

    // Local forward of kit3d Islander rig is (0, 0, -1).
    const expectedWorldForward: Record<HopDirection, [number, number, number]> = {
      forward: [0, 0, -1],
      back: [0, 0, 1],
      left: [-1, 0, 0],
      right: [1, 0, 0],
    };

    for (const direction of ['forward', 'back', 'left', 'right'] as const) {
      const sample = sampleHop({
        fromRow: 0,
        fromCol: 4,
        toRow: direction === 'forward' ? 1 : direction === 'back' ? -1 : 0,
        toCol: direction === 'right' ? 5 : direction === 'left' ? 3 : 4,
        progress: 0.4,
        direction,
      });
      expect(sample.yaw).toBe(directionYaw(direction));
      poseCrossingIslander(rig, { sample, progress: 0.4 });
      rig.root.updateMatrixWorld(true);

      const forwardVec = new Vector3(0, 0, -1).applyAxisAngle(new Vector3(0, 1, 0), rig.root.rotation.y);
      const exp = expectedWorldForward[direction];
      expect(forwardVec.x, direction).toBeCloseTo(exp[0], 5);
      expect(forwardVec.y, direction).toBeCloseTo(exp[1], 5);
      expect(forwardVec.z, direction).toBeCloseTo(exp[2], 5);
    }

    rig.dispose();
    materials.dispose();
  });

  it('applies crouch squash on press and respects Reduce Motion', () => {
    const crouched = sampleHop({
      fromRow: 0,
      fromCol: 4,
      toRow: 0,
      toCol: 4,
      progress: 0,
      direction: 'forward',
      crouch: 1,
      reducedMotion: false,
    });
    expect(crouched.scaleY).toBeLessThan(0.85);
    expect(crouched.scaleX).toBeGreaterThan(1.05);

    const reducedCrouch = sampleHop({
      fromRow: 0,
      fromCol: 4,
      toRow: 0,
      toCol: 4,
      progress: 0,
      direction: 'forward',
      crouch: 1,
      reducedMotion: true,
    });
    expect(reducedCrouch.scaleY).toBe(1);
    expect(reducedCrouch.scaleX).toBe(1);
    expect(hopArcHeight(0.5, true)).toBeLessThan(hopArcHeight(0.5, false));
  });
});
