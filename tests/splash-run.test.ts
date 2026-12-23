/**
 * splash p1.08 (issue #476): the round outside React (play/run.ts). Touches queue and reach the engine at the next
 * frame; ids that never touched down while the surface was active cut nothing; pause and resume wait for the tap.
 */
import { describe, expect, it } from 'vitest';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { SplashRun } from '../src/arcade/games/fruit-splash/play/run';
import { tossesOf, round } from './fixtures/splash';
import { TICKS_PER_SECOND } from '../src/arcade/games/fruit-splash/splash/tuning';

const noop = () => {};
function started(seed = 5) {
  const run = new SplashRun({ level: 'w1-1', seed, helper: false });
  run.configure({ active: true, helper: false, onHud: noop, onEnd: noop, onDone: noop });
  return run;
}
/** Steps the run to `tick` one frame of 1/240 s at a time. */
const to = (run: SplashRun, tick: number) => { while (run.state.tick < tick && run.state.phase === 'play') run.step(1 / TICKS_PER_SECOND); };

describe('the round outside React', () => {
  const first = tossesOf(round(5))[0];
  const apex = first.launch + Math.round((first.vy / first.pull) * TICKS_PER_SECOND);

  it('slices a fruit with a touch that came down on the surface', () => {
    const run = started();
    to(run, apex);
    const at = objectAt(first, apex);
    run.touchDown(1, at.x - 0.3, at.y);
    run.touchMove(1, at.x + 0.3, at.y);
    run.step(0);
    expect(run.state.score).toBe(1);
  });

  it('cuts nothing with a move or lift whose id never touched down (a drag that began on Pause or Finish)', () => {
    const run = started();
    to(run, apex);
    const at = objectAt(first, apex);
    run.touchMove(9, at.x - 0.3, at.y);
    run.touchMove(9, at.x + 0.3, at.y);
    run.touchUp(9);
    run.step(1 / 60);
    expect(run.state.score).toBe(0);
    expect(run.state.hands.fingers).toHaveLength(0);
  });

  it('ignores a touchdown while the surface is inactive, and its later moves', () => {
    const run = started();
    to(run, apex - 10);
    run.configure({ active: false, helper: false, onHud: noop, onEnd: noop, onDone: noop });
    run.touchDown(3, 0, 0.5);
    run.configure({ active: true, helper: false, onHud: noop, onEnd: noop, onDone: noop });
    run.touchMove(3, 0.3, 0.5);
    run.step(0);
    expect(run.state.hands.fingers).toHaveLength(0);
  });

  it('pauses when inactive, waits for a tap, and the tap during the hold reaches the engine and resumes the round', () => {
    const hud: string[] = [];
    const run = started();
    run.onHud = h => hud.push(h.hold);
    to(run, apex - 30);
    run.touchDown(1, 0, 0.2);
    run.configure({ active: false, helper: false, onHud: h => hud.push(h.hold), onEnd: noop, onDone: noop });
    expect(run.state.hold).toBe('paused');
    expect(run.state.hands.fingers).toHaveLength(0);
    run.configure({ active: true, helper: false, onHud: h => hud.push(h.hold), onEnd: noop, onDone: noop });
    expect(run.state.hold).toBe('tap');
    run.touchDown(2, first.x0 - 0.3, 0.5);
    run.step(1 / 60);
    expect(run.state.hold).toBe('count');
    for (let k = 0; k < 100 && run.state.hold !== 'none'; k++) run.step(1 / 60);
    expect(run.state.hold).toBe('none');
    // The resuming finger never cuts until it lifts, even dragged through the fruit.
    const at = objectAt(first, run.state.tick);
    run.touchMove(2, at.x + 0.3, at.y);
    run.step(0);
    expect(run.state.score).toBe(0);
    expect(hud).toEqual(expect.arrayContaining(['paused', 'tap', 'count', 'none']));
  });

  it('fixes the result once, then reports it once', () => {
    const ends: unknown[] = [], dones: unknown[] = [];
    const run = started();
    run.configure({ active: true, helper: false, onHud: noop, onEnd: f => ends.push(f), onDone: r => dones.push(r) });
    for (let k = 0; k < 4000 && run.state.phase === 'play'; k++) run.step(1 / 60);
    run.step(1 / 60);
    expect(ends).toEqual([{ result: expect.objectContaining({ cleared: true, stars: 1 }), helped: false }]);
    expect(dones).toHaveLength(1);
  });
});
