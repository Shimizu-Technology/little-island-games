/**
 * p2.11 (issue #195), turning the device in the middle of a flight (spec: Pausing): on a phone or an iPad, either
 * way, a moving flight freezes, shows "Tap to fly", counts 3, 2, 1 and carries on with the same state. The game
 * stays just as fair: the same seed and engine state, and the view seam's numbers after the turn are the ones a
 * flight begun at that size would have. Flown through the board's own frame (play/frame.ts), the real forest and
 * its view seam (three/view.ts), at every size #381 measured, as the board turns (Board.tsx: `run.hold()`).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { defaultLook } from '../src/islander/look';
import { decodeSteps } from '../src/arcade/games/fruit-bat-flight/flight/bot';
import { flightLevel, type FlightLevel } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import type { FlightState } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { COUNT_TICKS, DT } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import { drawFlightFrame } from '../src/arcade/games/fruit-bat-flight/play/frame';
import { FlightStage } from '../src/arcade/games/fruit-bat-flight/play/scene';
import { flightView } from '../src/arcade/games/fruit-bat-flight/three/view';
import type { FlightProofs } from '../scripts/arcade/prove-flight';

vi.mock('react-native-svg', () => ({ default: 'svg', G: 'g', Path: 'path', Circle: 'circle' }));

const proofs: FlightProofs = JSON.parse(readFileSync(new URL('./fixtures/flight-proofs.json', import.meta.url), 'utf8'));
/** #381's eight screens, as the four devices held each way. */
const DEVICES: [number, number][] = [[390, 844], [320, 568], [820, 1180], [1024, 1366]];
/** What the freeze, "Tap to fly" and the count may change: the phase, the count's ticks and the event counter. */
const PAUSE_ONLY = new Set(['phase', 'count', 'cue', 'event']);
const same = (a: FlightState, b: FlightState) =>
  Object.keys(a).filter((k) => !PAUSE_ONLY.has(k) && JSON.stringify(a[k as keyof FlightState]) !== JSON.stringify(b[k as keyof FlightState]));

type Flown = { result: ReturnType<FlightRun['result']>; final: FlightState; turns: number; seed: number };
/**
 * A proved clear of `level` (Endless: its proved flight, finished at 30 trees), drawn at `size`; with `turn`, the
 * device turns every 2.5 s of flight and checks each turn.
 */
function fly(level: FlightLevel | 'endless', size: [number, number], turn: boolean, fails: string[]): Flown {
  const run = new FlightRun(level, 0, false);
  run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
  const world = level === 'endless' ? 'w1' : level.world;
  const stage = new FlightStage({ world, look: defaultLook });
  const proof = level === 'endless' ? proofs.endless.seeds[String(run.seed)].off : proofs.levels[level.id][String(run.seed)].clear.off;
  const steps = decodeSteps(proof).filter((s) => s.input === 'tap');
  const label = `${level === 'endless' ? 'endless' : level.id} ${size.join('x')}`;
  let [w, h] = size, k = 0, flown = 0, turns = 0;
  let held: FlightState | null = null;
  for (let f = 0; f < 40_000 && !run.result(); f++) {
    const st = run.state;
    while (k < steps.length && steps[k].time <= st.time) {
      run.tap();
      k++;
    }
    if (st.phase === 'ready') run.tap();
    if (level === 'endless' && st.passed >= 30) run.finish();
    const ticks = k < steps.length ? Math.max(1, Math.min(4, steps[k].time - st.time)) : 4;
    drawFlightFrame(run, stage, ticks * DT, w, h, false);
    const s = run.state;
    if (held && s.phase === 'fly') {
      // Only through the count: "Tap to fly", then 3, 2, 1.
      if (st.phase !== 'count') fails.push(`${label} turn ${turns}: flying again from ${st.phase}, with no count`);
      else {
        // Back in flight: everything the rules keep is as it was when the device turned.
        const off = same(held, st);
        if (off.length) fails.push(`${label} turn ${turns}: ${off.join(', ')} changed`);
        held = null;
      }
    }
    if (turn && run.moving && s.phase === 'fly' && (flown += ticks * DT) > 2.5) {
      flown = 0;
      const before = run.state;
      [w, h] = [h, w];
      run.hold();
      turns++;
      if (run.state.phase !== 'ready') fails.push(`${label} turn ${turns}: ${run.state.phase}, not "Tap to fly"`);
      const off = same(before, run.state);
      if (off.length) fails.push(`${label} turn ${turns}: the freeze changed ${off.join(', ')}`);
      held = before;
      // The next frame is drawn at the new size, still: the view seam is the one a flight begun at this size has.
      drawFlightFrame(run, stage, 0, w, h, false);
      const fresh = flightView(w, h);
      const v = stage.world.currentView;
      for (const key of ['landscape', 'playfieldFillY', 'islanderScreenX', 'aheadH', 'visibleWorldWidth'] as const)
        if (Math.abs(Number(v[key]) - Number(fresh[key])) > 1e-9) fails.push(`${label} turn ${turns}: the view's ${key} is ${v[key]}, not ${fresh[key]}`);
    }
  }
  stage.dispose();
  if (!run.result()) fails.push(`${label}: did not finish`);
  return { result: run.result(), final: run.state, turns, seed: run.seed };
}

describe('turning the device in the middle of a flight', () => {
  it.each(DEVICES.flatMap(([a, b]) => [[`${a}x${b}`, [a, b]], [`${b}x${a}`, [b, a]]] as [string, [number, number]][]))(
    'from %s, either way and back: frozen to "Tap to fly", 3, 2, 1, the same flight, the same result, the view of the new size',
    (_, size) => {
      const fails: string[] = [];
      for (const level of [flightLevel('w1-1')!, flightLevel('w4-8')!, flightLevel('w6-8')!, 'endless' as const]) {
        const still = fly(level, size, false, fails);
        const turned = fly(level, size, true, fails);
        const label = level === 'endless' ? 'endless' : level.id;
        expect(turned.turns, label).toBeGreaterThanOrEqual(3);
        expect(turned.seed, label).toBe(still.seed);
        // The same flight to the end: the turns cost nothing and gave nothing.
        expect(turned.result, label).toEqual(still.result);
        expect(same(turned.final, still.final), label).toEqual([]);
      }
      expect(fails).toEqual([]);
    },
  );

  // p2.11 (#195) review N-2: the turns above come mid-flight with no protection; these come while protected and mid-count.
  it('while protected after a hit, and again in the middle of the 3, 2, 1 count: protection kept whole, the count started over', () => {
    const run = new FlightRun(flightLevel('w1-1')!, 0, false);
    run.configure({ active: true, helper: false, onHud: () => {}, onSound: () => {}, onEnd: () => {} });
    const stage = new FlightStage({ world: 'w1', look: defaultLook });
    let [w, h] = [390, 844];
    const draw = (dt: number) => drawFlightFrame(run, stage, dt, w, h, false);
    const turn = () => {
      [w, h] = [h, w];
      run.hold();
      draw(0);
    };
    // Into the first tree, then a tap from the hover: flying again, protected.
    for (let i = 0; i < 60 * 20 && run.state.lives.hit === 0; i++) {
      if (run.state.phase === 'start') run.tap();
      draw(DT);
    }
    expect(run.state.phase).toBe('hover');
    run.tap();
    for (let i = 0; i < 12; i++) draw(DT);
    expect(run.state.phase).toBe('fly');
    expect(run.state.protect).toBeGreaterThan(0);
    // Turned while protected: frozen to "Tap to fly" with the protection left exactly as it was.
    const protectedAt = run.state;
    turn();
    expect(run.state.phase).toBe('ready');
    expect(run.state.protect).toBe(protectedAt.protect);
    expect(same(protectedAt, run.state)).toEqual([]);
    // The count starts; turned again halfway through it: back to "Tap to fly", nothing else changed.
    run.tap();
    for (let i = 0; i < COUNT_TICKS / 2; i++) draw(DT);
    expect(run.state.phase).toBe('count');
    expect(run.state.count).toBeLessThan(COUNT_TICKS);
    const counting = run.state;
    turn();
    expect(run.state.phase).toBe('ready');
    expect(same(counting, run.state)).toEqual([]);
    // The next tap counts 3, 2, 1 from the start, and the flight goes on protected as it was when the device first turned.
    run.tap();
    draw(DT);
    expect(run.state.phase).toBe('count');
    expect(run.state.count).toBe(COUNT_TICKS - 1);
    for (let i = 0; i < COUNT_TICKS + 5 && run.state.phase === 'count'; i++) {
      expect(run.state.protect).toBe(protectedAt.protect);
      draw(DT);
    }
    expect(run.state.phase).toBe('fly');
    expect(run.state.protect).toBe(protectedAt.protect);
    expect(run.state.lives).toEqual(protectedAt.lives);
    // And on it flies from where it was, its protection running down again.
    for (let i = 0; i < 3; i++) draw(DT);
    expect(run.state.x).toBeGreaterThan(protectedAt.x);
    expect(run.state.protect).toBeLessThan(protectedAt.protect);
    stage.dispose();
  });

  it('goes red for a turn that changes the engine state: a turn that also drops a heart is caught', () => {
    const a = new FlightRun(flightLevel('w1-1')!, 0, false).state;
    const b = { ...a, lives: { ...a.lives, hearts: a.lives.hearts - 1 } };
    expect(same(a, b)).toEqual(['lives']);
    expect(same(a, { ...a, phase: 'ready', count: 0 })).toEqual([]);
  });
});
