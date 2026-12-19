/**
 * p2.11 (issue #195), Helper switched in the middle of a flight (spec: Helper; "Writes that can't happen"). It
 * changes only what Helper changes, and only from that moment: the hearts, the speed and the fall at once, the
 * wider openings for trees placed from then on (a tree already standing keeps its opening). A round that had
 * Helper on at any moment counts as helped for good, so it never counts as independent. The flying worlds'
 * Helper text names the wider openings and the gentler fall.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeSteps } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import type { FlightState } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { flightLevel, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { DT, HELPER_OPEN, HELPER_PACE } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { FLIGHT_HELPER } from '../src/arcade/games/fruit-bat-flight/play/words';
import type { FlightProofs } from '../scripts/arcade/prove-flight';

const proofs: FlightProofs = JSON.parse(readFileSync(new URL('./fixtures/flight-proofs.json', import.meta.url), 'utf8'));
/** What switching Helper may change on the tick it is switched: itself, the hearts, the speed and the fall (and a gust laid by place). */
const HELPER_CHANGES = new Set(['helper', 'helped', 'lives', 'x', 'y', 'vy', 'wind']);

/**
 * A proved clear of `level` replayed tick by tick, Helper set to `helper(frame)` before each frame. Each frame is
 * one tick, so two runs' frames line up exactly.
 */
function fly(level: FlightLevel, helper: (frame: number) => boolean, frames: number) {
  const run = new FlightRun(level, 0, false);
  const set = (on: boolean) => run.configure({ active: true, helper: on, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  set(false);
  const steps = decodeSteps(proofs.levels[level.id][String(run.seed)].clear.off).filter((s) => s.input === 'tap');
  const states: FlightState[] = [];
  let k = 0;
  for (let f = 0; f < frames && !run.result(); f++) {
    set(helper(f));
    while (k < steps.length && steps[k].time <= run.state.time) {
      run.tap();
      k++;
    }
    // After a bump (a Helper flight no longer matches the proved taps), on from the hover.
    if (run.state.phase === 'ready' || run.state.phase === 'hover') run.tap();
    run.step(DT);
    states.push(run.state);
  }
  return { states, run };
}

describe('Helper switched on in the middle of a flight', () => {
  it.each([['w1-4'], ['w3-6'], ['w5-8']] as const)('%s: the same flight until then; from then on Helper\'s hearts, speed and fall, and wider openings only for trees placed after (the next seven always stand)', (id) => {
    const level = flightLevel(id)!;
    const AT = 360;
    const plain = fly(level, () => false, AT + 1800);
    const helped = fly(level, (f) => f >= AT, AT + 1800);
    // Until the switch, the very same flight.
    for (let f = 0; f < AT; f++) expect(helped.states[f], `frame ${f}`).toEqual(plain.states[f]);
    const was = plain.states[AT - 1], now = helped.states[AT];
    expect(was.phase).toBe('fly');
    // On the switch: Helper's own hearts, and only what Helper changes.
    expect(now.helper).toBe(true);
    expect(now.helped).toBe(true);
    expect(now.lives.maxHearts).toBe(5);
    expect(now.lives.hearts - now.lives.maxHearts).toBe(was.lives.hearts - was.lives.maxHearts);
    expect(Object.keys(now).filter((key) => JSON.stringify(now[key as keyof FlightState]) !== JSON.stringify(plain.states[AT][key as keyof FlightState]) && !HELPER_CHANGES.has(key))).toEqual([]);
    // The slower flight, from that tick.
    const dx = now.x - was.x, plainDx = plain.states[AT].x - was.x;
    expect(dx / plainDx).toBeCloseTo(HELPER_PACE, 9);
    // Trees already standing keep their openings; each tree placed after is wider by Helper's own amount.
    const openAt = (s: FlightState, i: number) => (i >= s.first && i < s.first + s.trees.length ? s.trees[i - s.first].open : null);
    const standing = new Set(Array.from({ length: was.trees.length }, (_, j) => was.first + j));
    let later = 0;
    for (let f = AT; f < helped.states.length && f < plain.states.length; f++) {
      const h = helped.states[f], p = plain.states[f];
      for (let j = 0; j < h.trees.length; j++) {
        const i = h.first + j, ref = openAt(p, i);
        if (ref === null) continue;
        if (standing.has(i)) expect(h.trees[j].open, `tree ${i}, standing at the switch`).toBe(ref);
        else {
          expect(h.trees[j].open - ref, `tree ${i}, placed after`).toBeCloseTo(HELPER_OPEN, 12);
          later++;
        }
      }
    }
    expect(later).toBeGreaterThan(0);
  });
});

describe('a helped round never counts as independent', () => {
  it.each([['w1-1'], ['w4-8']] as const)('%s: Helper on for a moment and off again: helped for good, to the result', (id) => {
    const level = flightLevel(id)!;
    const { run, states } = fly(level, (f) => f >= 300 && f < 420, 60_000);
    expect(states.some((s) => s.helper)).toBe(true);
    expect(states.at(-1)!.helper).toBe(false);
    expect(states.slice(300).every((s) => s.helped)).toBe(true);
    expect(run.result()?.helped).toBe(true);
    // Never switched: not helped.
    const plain = fly(level, () => false, 60_000);
    expect(plain.run.result()?.outcome).toBe('cleared');
    expect(plain.run.result()?.helped).toBe(false);
  });
});

describe("the flying worlds' Helper text", () => {
  it('names the wider openings and the gentler fall', () => {
    expect(FLIGHT_HELPER).toMatch(/[Ww]ider openings/);
    expect(FLIGHT_HELPER).toMatch(/gentler fall/);
  });
});
