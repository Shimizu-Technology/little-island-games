/**
 * The test-build frame meters count the frames that reached the screen. A GPU stall must read as slow
 * even while the JS callbacks stay fast, which used to read 0.0%, and where the screen can't be read the
 * meter says it fell back to JS timing.
 */
import { describe, expect, it } from 'vitest';
import { shownFrames, type PresentedFrames } from '../src/arcade/kit3d/shownFrames';
import * as crab from '../src/arcade/games/crab-crossing/play/meter';
import * as palm from '../src/arcade/games/palm-patrol/play/meter';
import * as canoe from '../src/arcade/games/canoe-cargo/play/meter';
import * as rail from '../src/arcade/games/rail-parade/play/meter';
import * as bat from '../src/arcade/games/fruit-bat-flight/play/meter';

const FRAME = 1000 / 60;
/** expo-gl's log, as the display link writes it: the last eight times, in seconds. */
function display() {
  const log: PresentedFrames = { presented: 0, times: [] };
  return { log, show: (ms: number) => { log.presented++; log.times = [...log.times, ms / 1000].slice(-8); } };
}

describe('the reader', () => {
  it('is missing where expo-gl has no getter', () => {
    expect(shownFrames(1, undefined)).toBeUndefined();
    expect(shownFrames(1, null)).toBeUndefined();
  });
  it('calls the getter only when asked, and keeps to JS timing where the surface has no log', () => {
    let calls = 0, log: PresentedFrames | null = null;
    const shown = shownFrames(1, () => { calls++; return log; })!;
    expect(calls).toBe(0);
    expect(shown()).toBeUndefined();
    expect(calls).toBe(1);
    // One meter never mixes the two clocks, even if a log turned up later.
    log = { presented: 1, times: [1] };
    expect(shown()).toBeUndefined();
    expect(calls).toBe(1);
  });
  it('gives each frame once, keeps every gap when JS misses ticks, and stops when the view is gone', () => {
    const d = display();
    let gone = false;
    const shown = shownFrames(1, () => (gone ? null : d.log))!;
    // The first ask only marks the start: what was shown before it is not the meter's.
    d.show(0);
    expect(shown()).toEqual([]);
    d.show(16);
    expect(shown()).toEqual([16]);
    expect(shown()).toEqual([]);
    d.show(50); d.show(66);
    expect(shown()).toEqual([50, 66]);
    gone = true;
    expect(shown()).toEqual([]);
  });
});

describe.each([['Crab Crossing', crab], ['Palm Patrol', palm], ['Canoe Cargo', canoe], ['Rail Parade', rail], ['Fruit Bat Flight', bat]] as const)('%s', (_name, meter) => {
  it('counts a GPU stall as slow while every JS callback stays fast, and says the number is the screen\'s', () => {
    const d = display(), shown = shownFrames(1, () => d.log)!;
    const screen = crab.emptyTally(), js = crab.emptyTally(), onScreen = new meter.FrameClock(), onJs = new meter.FrameClock();
    for (let tick = 0; tick < 101; tick++) {
      // JS draws every tick. From tick 50 the screen stands still for six frames.
      if (tick < 50 || tick >= 56) d.show(tick * FRAME);
      onScreen.frame(shown()!, true, screen);
      onJs.frame(tick * FRAME, true, js);
    }
    expect(js.slow).toBe(0);
    expect(meter.describeTally(js).text).toBe('2 s measured · 0.0% of frames slower than 33 ms (JS timing)');
    // The first tick's frame was drawn before play, so the chain starts at the second.
    expect(screen).toMatchObject({ frames: 93, slow: 1 });
    expect(screen.ms).toBeCloseTo(99 * FRAME, 5);
    expect(meter.describeTally(screen).text).toBe('2 s measured · 1.1% of frames slower than 33 ms (screen)');
  });
  it('never counts a pause, though the frames drawn around it are shown ticks later', () => {
    const d = display(), shown = shownFrames(1, () => d.log)!, t = crab.emptyTally(), clock = new meter.FrameClock();
    const tick = (playing: boolean) => clock.frame(shown()!, playing, t);
    tick(true);
    d.show(0); tick(true);
    d.show(16); tick(true);
    // Paused during a stall: the stall was played, so it counts. Then one still picture, shown while nothing ticks.
    d.show(116); tick(false);
    d.show(132);
    expect(t).toMatchObject({ frames: 2, slow: 1, ms: 116 });
    // Back 700 ms later: too short to be dropped by length, so only the broken chain keeps it out.
    tick(true);
    d.show(832); tick(true);
    d.show(848); tick(true);
    expect(t).toMatchObject({ frames: 3, slow: 1, ms: 132 });
  });
  it('labels nothing before the first frame, and the screen even if it never shows one', () => {
    const t = crab.emptyTally();
    expect(meter.describeTally(t).text).toBe('0 s measured · 0.0% of frames slower than 33 ms');
    new meter.FrameClock().frame([], true, t);
    expect(meter.describeTally(t).text).toBe('0 s measured · 0.0% of frames slower than 33 ms (screen)');
  });
});
