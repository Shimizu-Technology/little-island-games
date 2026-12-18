/**
 * p2.04 (issue #188): one flight outside React (play/controller.ts), driven as the board drives it:
 * taps as fingers go down, drawn frames, Pause, turning the device, Helper and Finish. The engine is
 * the real one.
 */
import { describe, expect, it, vi } from 'vitest';
import { createFlightIn, flightIn, type FlightCue, type FlightResult } from '../src/arcade/games/fruit-bat-flight/flight/engine';
import { courseFor } from '../src/arcade/games/fruit-bat-flight/flight/course';
import { flightLevel, flightSeed } from '../src/arcade/games/fruit-bat-flight/flight/levels';
import { COUNT_TICKS, LANDED_TICKS, LIFT, TICKS_PER_SECOND } from '../src/arcade/games/fruit-bat-flight/flight/tuning';
import { FlightRun } from '../src/arcade/games/fruit-bat-flight/play/controller';
import type { FlightHud } from '../src/arcade/games/fruit-bat-flight/play/hud';

const FRAME = 1 / 60;
const W11 = flightLevel('w1-1')!;

function setUp(level: typeof W11 | 'endless' = W11, helper = false) {
  const run = new FlightRun(level, 0, helper),
    huds: FlightHud[] = [],
    sounds: FlightCue[] = [],
    ends: FlightResult[] = [];
  const configure = (active: boolean, h = helper) => run.configure({ active, helper: h, onHud: (x) => huds.push(x), onSound: (c) => sounds.push(c), onEnd: (r) => ends.push(r) });
  configure(true);
  const frames = (seconds: number, dt = FRAME) => {
    for (let t = 0; t < seconds - 1e-9; t += dt) run.step(dt);
  };
  return { run, huds, sounds, ends, configure, frames };
}

describe('taps', () => {
  it('plays a proved seed of the level', () => {
    const { run } = setUp();
    expect(W11.seeds).toContain(run.seed);
    expect(run.seed).toBe(flightSeed(W11, 0));
  });

  it('waits for the first tap, however long the Islander hovers', () => {
    const { run, frames } = setUp();
    frames(30);
    expect(run.state.phase).toBe('start');
    expect(run.state.time).toBe(0);
    expect(run.currentHud.tapToFly).toBe(true);
  });

  it('applies a tap made before the first drawn frame on that frame, before time moves: the lift starts there', () => {
    const { run, sounds } = setUp();
    run.tap();
    expect(run.state.phase).toBe('start');
    run.step(FRAME);
    expect(run.state.phase).toBe('fly');
    expect(sounds[0]).toBe('lift');
    // The lift came first, then one frame of flight: rising at once, slowed by one frame of pull.
    const ticks = Math.round(FRAME * TICKS_PER_SECOND);
    expect(run.state.sinceLift).toBe(ticks);
    expect(run.state.vy).toBeGreaterThan(LIFT - 2.44 * FRAME - 1e-9);
    expect(run.state.y).toBeGreaterThan(0.5);
  });

  it('never drops a fast tap: each one lifts again, even two inside one frame', () => {
    const { run, sounds, frames } = setUp();
    run.tap();
    run.step(FRAME);
    frames(0.2);
    const before = run.state.event;
    run.tap();
    run.tap();
    run.step(FRAME);
    expect(sounds.filter((c) => c === 'lift')).toHaveLength(3);
    expect(run.state.event - before).toBeGreaterThanOrEqual(2);
    // A tap sets the speed, never adds to it: the second tap of the frame lifts to the same speed.
    expect(run.state.sinceLift).toBe(4);
    for (let k = 0; k < 6; k++) {
      run.tap();
      run.step(FRAME);
      expect(run.state.sinceLift, `tap ${k}`).toBe(4);
    }
  });

  it('counts the same flight however the frames cut time', () => {
    const a = setUp(), b = setUp();
    a.run.tap();
    b.run.tap();
    // The same taps, at the same moments, over frames of 1/60 s and of 1/30 s.
    for (let i = 0; i < 90; i++) {
      a.run.step(FRAME);
      if ((i + 1) % 20 === 0) a.run.tap();
    }
    for (let i = 0; i < 45; i++) {
      b.run.step(FRAME * 2);
      if ((i + 1) % 10 === 0) b.run.tap();
    }
    expect(b.run.state).toEqual(a.run.state);
  });
});

describe('pause, turning and the app going away', () => {
  it('freezes exactly, then shows "Tap to fly"; that tap only starts the count; the flight carries on exactly as it was', () => {
    const ref = setUp(), { run, configure, frames, huds } = setUp();
    for (const r of [ref, { run, frames }]) {
      r.run.tap();
      r.frames(0.5);
    }
    configure(false);
    const frozen = run.state;
    expect(frozen.phase).toBe('paused');
    // Frames while paused (the board draws still frames with dt 0) and taps change nothing.
    run.tap();
    run.step(0);
    frames(2);
    expect(run.state).toBe(frozen);
    configure(true);
    expect(run.state.phase).toBe('ready');
    expect(huds.at(-1)!.tapToFly).toBe(true);
    frames(3);
    expect(run.state.phase).toBe('ready');
    run.tap();
    run.step(FRAME);
    expect(run.state.phase).toBe('count');
    expect(run.currentHud.count).toBe(3);
    // Taps during the count do nothing.
    run.tap();
    frames(COUNT_TICKS / TICKS_PER_SECOND);
    expect(run.state.phase).toBe('fly');
    // No lift in the count: nothing heard since the freeze, and no time flown in it.
    expect(run.state.sinceLift - frozen.sinceLift).toBe(run.state.time - frozen.time);
    frames(0.5);
    // A flight never paused, flown to the same moment, is in the same place.
    while (ref.run.state.time < run.state.time) ref.run.step(1 / TICKS_PER_SECOND);
    expect(ref.run.state.time).toBe(run.state.time);
    expect(run.state.x).toBeCloseTo(ref.run.state.x, 9);
    expect(run.state.y).toBeCloseTo(ref.run.state.y, 9);
    expect(run.state.vy).toBeCloseTo(ref.run.state.vy, 9);
  });

  it('drops taps waiting for a frame when it pauses, so none lands after the freeze', () => {
    const { run, configure } = setUp();
    run.tap();
    run.step(FRAME);
    run.tap();
    configure(false);
    configure(true);
    run.step(FRAME);
    expect(run.state.phase).toBe('ready');
  });

  it('freezes a moving flight when the device turns, and comes back to "Tap to fly"', () => {
    const { run, frames } = setUp();
    run.tap();
    frames(0.4);
    const x = run.state.x;
    run.hold();
    expect(run.state.phase).toBe('ready');
    frames(1);
    expect(run.state.x).toBe(x);
  });

  it('keeps a tap made as the flight appears when the board settles its size before the first frame', () => {
    const { run } = setUp();
    run.tap();
    run.hold();
    run.step(FRAME);
    expect(run.state.phase).toBe('fly');
  });

  it('comes back to the hover it left, with no count', () => {
    const { run, configure } = setUp();
    configure(false);
    configure(true);
    expect(run.state.phase).toBe('start');
    run.tap();
    run.step(FRAME);
    expect(run.state.phase).toBe('fly');
  });
});

/** Taps once from each hover and never otherwise: every tree is hit, until out of hearts. */
function crashOut(r: ReturnType<typeof setUp>) {
  for (let i = 0; i < 60 * 120 && !r.run.state.end; i++) {
    if (r.run.state.phase === 'start' || r.run.state.phase === 'hover') r.run.tap();
    r.run.step(FRAME);
  }
}

describe('the end of a flight', () => {
  it('lands softly out of hearts and reports the result about a second after landing', () => {
    const r = setUp();
    crashOut(r);
    expect(r.run.state.phase).toBe('landing');
    expect(r.ends).toEqual([]);
    expect(r.run.currentHud.over).toBe(true);
    let frames = 0;
    while (!r.ends.length && frames < 600) {
      r.run.step(FRAME);
      frames++;
    }
    expect(r.ends).toHaveLength(1);
    expect(r.ends[0]).toMatchObject({ cleared: false, outcome: 'game-over', stars: 0, helped: false, end: 'hearts' });
    expect(r.ends[0].detail).toMatch(/^\d+ palms passed · \d+ golden fruit · 3 hits$/);
    // Most of a second on the leaves, after the fall.
    expect(frames).toBeGreaterThanOrEqual(Math.floor((LANDED_TICKS / TICKS_PER_SECOND) * 60));
    // Nothing more is reported.
    r.run.step(FRAME);
    expect(r.ends).toHaveLength(1);
  });

  it('says itself whether the flight was helped: Helper on for a moment marks it, even when switched off again', () => {
    const r = setUp();
    r.run.tap();
    r.frames(0.3);
    r.configure(true, true);
    r.run.step(FRAME);
    expect(r.run.state.helper).toBe(true);
    r.configure(true, false);
    r.run.step(FRAME);
    crashOut(r);
    r.frames(3);
    expect(r.ends[0].helped).toBe(true);
  });

  it('ends at once when Helper is turned off on the Pause sheet after three hits, with no "Tap to fly" in between', () => {
    const r = setUp(W11, true);
    for (let i = 0; i < 60 * 120 && r.run.state.lives.hearts > 2; i++) {
      if (r.run.state.phase === 'start' || r.run.state.phase === 'hover') r.run.tap();
      r.run.step(FRAME);
    }
    expect(r.run.state.lives.hearts).toBe(2);
    r.configure(false, true);
    expect(r.run.state.phase).toBe('paused');
    // Helper off on the Pause sheet, then Resume.
    r.configure(false, false);
    const shown = r.huds.length;
    r.configure(true, false);
    expect(r.ends).toHaveLength(1);
    expect(r.ends[0]).toMatchObject({ outcome: 'game-over', end: 'helper', helped: true });
    expect(r.run.state.phase).toBe('over');
    expect(r.run.currentHud).toMatchObject({ over: true });
    expect(r.huds.slice(shown).some((h) => h.tapToFly && !h.over)).toBe(false);
  });

  it('gives Endless hearts too, and Finish ends it keeping the score', () => {
    const r = setUp('endless');
    expect(r.run.currentHud).toMatchObject({ target: null, fruitGoal: null, hearts: 3, max: 3 });
    r.run.tap();
    r.frames(1);
    r.run.finish();
    r.run.step(FRAME);
    expect(r.ends).toHaveLength(1);
    expect(r.ends[0]).toMatchObject({ cleared: false, outcome: 'stopped', end: 'finish', score: r.run.state.score });
  });

  it('ignores Finish in a level, and taps and Finish while inactive', () => {
    const r = setUp();
    r.run.finish();
    r.run.step(FRAME);
    expect(r.run.state.phase).toBe('start');
    r.configure(false);
    r.run.tap();
    r.configure(true);
    r.run.step(FRAME);
    expect(r.run.state.phase).toBe('start');
  });

  it('flies the same rules and course the engine proves', () => {
    const r = setUp();
    const rules = flightIn(courseFor(W11, r.run.seed), W11);
    expect(r.run.state).toEqual(createFlightIn(courseFor(W11, r.run.seed), W11, r.run.seed, false));
    r.run.tap();
    r.frames(1);
    expect(rules.validate(r.run.state)).toBe(true);
    expect(r.run.view()).toEqual(rules.view(r.run.state));
  });
});

it('publishes the HUD only when something on it changes', () => {
  const onHud = vi.fn(),
    run = new FlightRun(W11, 0, false);
  run.configure({ active: true, helper: false, onHud, onSound: () => {}, onEnd: () => {} });
  run.step(FRAME);
  expect(onHud).not.toHaveBeenCalled();
  run.tap();
  run.step(FRAME);
  expect(onHud).toHaveBeenCalledTimes(1);
  expect(onHud.mock.calls[0][0]).toMatchObject({ tapToFly: false, passed: 0, target: W11.target, fruitGoal: W11.fruitGoal });
  for (let i = 0; i < 20; i++) run.step(FRAME);
  expect(onHud).toHaveBeenCalledTimes(1);
});
