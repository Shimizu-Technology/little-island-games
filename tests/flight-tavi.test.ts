/**
 * p2.09 (issue #193): when Tavi cheers, without a screen. He cheers every 10 trees, at a level's last tree, and in
 * Endless when the score passes the best on the family board for the name on the card (never for a name with no
 * score there). He changes nothing in the rules. Since the ride (amendment 2, #463) the cheer is the ride's own: his
 * ears and head (three/ride.ts). The glider era's Tavi, who flew alongside, went with the glider (p1.13b).
 */
import { describe, expect, it } from 'vitest';
import { flightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { cheerFor, flightEndlessBest } from '../src/arcade/games/fruit-bat-flight/play/cheers';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import type { FlightCheerReason } from '../src/arcade/games/fruit-bat-flight/three/companion';
import { wantsTap } from './helpers/flight';

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;

/** A flight with the careful pilot: aims a little low in each opening and taps from each hover. */
function* flight(level: typeof W11 | 'endless', frames: number, best: number | null = null, seed = 3) {
  const run = new FlightRun(level, seed, false, best);
  const cheers: { reason: FlightCheerReason; passed: number; score: number }[] = [];
  run.configure({
    active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {},
    onCheer: (reason) => cheers.push({ reason, passed: run.view().passed, score: run.view().score }),
  });
  for (let i = 0; i < frames && !run.result(); i++) {
    const v = run.view();
    if (run.state.phase === 'start' || run.state.phase === 'hover' || (run.state.phase === 'fly' && wantsTap(v))) run.tap();
    run.step(FRAME);
    yield { run, cheers };
  }
}
function flyAll(level: typeof W11 | 'endless', seconds: number, best: number | null = null) {
  let last!: { run: FlightRun; cheers: { reason: FlightCheerReason; passed: number; score: number }[] };
  for (const step of flight(level, 60 * seconds, best)) last = step;
  return last;
}

describe('when Tavi cheers', () => {
  it('cheers every 10 trees, at the last tree first, and past the own best only in Endless with a best', () => {
    const at = (passed: number, score: number) => ({ passed, score });
    expect(cheerFor(at(9, 12), at(10, 13), 12, null)).toBe('ten-trees');
    expect(cheerFor(at(10, 13), at(10, 14), 12, null)).toBeNull();
    expect(cheerFor(at(11, 15), at(12, 16), 12, null)).toBe('last-tree');
    // Twenty trees at the last tree: one cheer, the last tree's.
    expect(cheerFor(at(19, 20), at(20, 21), 20, null)).toBe('last-tree');
    expect(cheerFor(at(3, 7), at(3, 8), null, 7)).toBe('own-best');
    expect(cheerFor(at(3, 8), at(3, 9), null, 7)).toBeNull();
    // A name with no score gets no such cheer, and a level never has one.
    expect(cheerFor(at(3, 0), at(3, 8), null, null)).toBeNull();
    expect(cheerFor(at(3, 7), at(3, 8), 12, 7)).toBeNull();
  });

  it('reads the best for the name on the card from the family board: this game only, and none for a name with none', () => {
    const scores = [
      { game: 'fruit-bat-flight' as const, name: 'Wren', score: 23 },
      { game: 'lagoon-run' as const, name: 'Juniper', score: 99 },
    ];
    expect(flightEndlessBest(scores, 'Wren')).toBe(23);
    expect(flightEndlessBest(scores, '  Wren ')).toBe(23);
    expect(flightEndlessBest(scores, 'Juniper')).toBeNull();
    expect(flightEndlessBest(scores, 'Tester')).toBeNull();
    expect(flightEndlessBest([], 'Tester')).toBeNull();
  });

  it('cheers in a real flight of W1-1 at ten trees and at the last tree, once each', () => {
    const { run, cheers } = flyAll(W11, 120);
    expect(run.result()?.outcome).toBe('cleared');
    expect(W11.target).toBe(12);
    expect(cheers.map(c => [c.reason, c.passed])).toEqual([['ten-trees', 10], ['last-tree', 12]]);
  });

  it('cheers in Endless when the score passes the best for the name, once, and never for a name with no score', () => {
    const best = 5;
    const withBest = flyAll('endless', 45, best).cheers;
    const own = withBest.filter(c => c.reason === 'own-best');
    expect(own).toHaveLength(1);
    expect(own[0].score).toBe(best + 1);
    const none = flyAll('endless', 45, flightEndlessBest([], 'Tester')).cheers;
    expect(none.some(c => c.reason === 'own-best')).toBe(false);
    expect(none.filter(c => c.reason === 'ten-trees').map(c => c.passed)).toEqual(
      withBest.filter(c => c.reason === 'ten-trees').map(c => c.passed),
    );
    expect(none.filter(c => c.reason === 'ten-trees').length).toBeGreaterThanOrEqual(2);
  });

  it('changes nothing in the rules: the same flight ends in the same state with and without him', () => {
    const plain = new FlightRun(W11, 3, false);
    plain.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    const cheered = flyAll(W11, 120).run;
    for (let i = 0; i < 60 * 120 && !plain.result(); i++) {
      const v = plain.view();
      if (plain.state.phase === 'start' || plain.state.phase === 'hover' || (plain.state.phase === 'fly' && wantsTap(v))) plain.tap();
      plain.step(FRAME);
    }
    expect(cheered.state).toEqual(plain.state);
    const endless = flyAll('endless', 20, 3).run.state,
      endlessPlain = flyAll('endless', 20, null).run.state;
    expect(endless).toEqual(endlessPlain);
    expect(Object.keys(endless)).not.toContain('best');
  });
});
