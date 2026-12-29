/**
 * order p1.22 G1, the end view's beach, part a: the short towers' widest end moves (shift and lower greatest, order p1.21), 60 frames a second while the camera moves. The check itself is tests/order-end-beach-sweep.ts; the
 * heights are split across files so CI's shards spread them (order p1.22 round 4). 60 frames a second where the end
 * camera's moves sideways and down are greatest and not 0 (2 to 22 fruit: tests/order-end-beach-a and -b), 15 frames
 * a second elsewhere and through every picnic, where the camera holds still.
 */
import { describe, expect, it, vi } from 'vitest';
import { beachSweep } from './order-end-beach-sweep';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const SLOW = process.env.LITTLE_ISLAND_SLOW_HOST ? 1_800_000 : 600_000;

describe('G1: the end view\'s beach covers the screen below the horizon on every frame checked', () => {
  it.each([[22, 15, 60]] as const)('%s fruit at %s frames a second (%s while the camera moves): every view, the tray left, middle and right, text 1 and 1.3, with and without Reduce Motion', (n, fps, moving) => {
    expect(beachSweep(n, fps, moving)).toBeGreaterThan(0);
  }, SLOW);
});
