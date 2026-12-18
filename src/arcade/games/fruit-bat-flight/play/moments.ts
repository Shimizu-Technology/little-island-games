/**
 * Every cue one call of the rules made, with where it happened (p2.08, issue #192). One tick can make
 * several, and the engine's own `cue` keeps only the last, so the controller listens to every one
 * (flight/engine.ts, `hearing`) and turns each into a moment: sounds play from moments, and the
 * scene's effects (a hit's leaf burst, the cloud, leaf and landing touches) start from them.
 */
import type { FlightCue, FlightState } from '../flight/engine';

export type FlightMoment = {
  readonly cue: FlightCue;
  /** Where the Islander was (H). For a bump: where they touched the tree, just before the hover. */
  readonly x: number;
  readonly y: number;
  /** A trail fruit's place in its line, from 1; 0 for every other cue. */
  readonly inLine: number;
  /** The centre of the tree that was hit (H), for a bump; null for every other cue. */
  readonly treeX: number | null;
};

const bits = (n: number) => {
  let c = 0;
  for (let v = n >>> 0; v; v &= v - 1) c++;
  return c;
};
/** Each small fruit taken between two states, as its place in its line, in the order the rules take them. */
function trailSteps(before: FlightState, after: FlightState): number[] {
  const steps: number[] = [];
  for (let k = 0; k < after.trees.length; k++) {
    const now = after.trees[k].trail;
    if (!now) continue;
    const was = before.trees[after.first + k - before.first]?.trail?.got ?? 0;
    let n = bits(was);
    for (let j = 0; j < 31; j++) if (now.got & (1 << j) && !(was & (1 << j))) steps.push(++n);
  }
  return steps;
}

/**
 * The moments `cues` make, in order, from the state before the call and after it. `treeX` gives a
 * tree's centre by its index.
 */
export function momentsOf(before: FlightState, after: FlightState, cues: readonly FlightCue[], treeX: (index: number) => number): FlightMoment[] {
  const steps = cues.includes('trail') ? trailSteps(before, after) : [];
  let step = 0;
  // A hit that leaves hearts lifts the Islander to hover in the opening on the same tick, so every cue of
  // that tick happened where they touched the tree, before the lift: a leaf brush stays on the leaf floor.
  const lifted = after.phase === 'hover' && cues.includes('bump');
  const x = lifted ? before.x : after.x, y = lifted ? before.y : after.y;
  return cues.map((cue): FlightMoment => {
    if (cue === 'bump') return { cue, x: before.x, y: before.y, inLine: 0, treeX: after.hit === null ? null : treeX(after.hit) };
    return { cue, x, y, inLine: cue === 'trail' ? (steps[step++] ?? 1) : 0, treeX: null };
  });
}
