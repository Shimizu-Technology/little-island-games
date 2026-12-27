/**
 * splash p1.08 (issue #476): the round outside React (play/run.ts). Touches queue and reach the engine at the next
 * frame; ids that never touched down while the surface was active cut nothing; pause and resume wait for the tap.
 *
 * splash p1.10 (issue #478): a 180° flip that keeps the size ends every touch as if lifted (chains pay as a lift pays
 * them), keeps the round playing, and leaves those ids dead until they touch down again; a change of size after the
 * opening settle freezes the round for the tap.
 */
import { describe, expect, it } from 'vitest';
import { objectAt } from '../src/arcade/games/fruit-splash/splash/arc';
import { SETTLE_TICKS, SplashRun } from '../src/arcade/games/fruit-splash/play/run';
import { FlipWatch, isFlip, ORIENTATION } from '../src/arcade/games/fruit-splash/play/flip';
import { tossesOf, round, withFruit } from './fixtures/splash';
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
    // The card opens after the end beat (splash p1.21), once.
    for (let k = 0; k < 120; k++) run.step(1 / 60);
    expect(dones).toHaveLength(1);
  });

});

describe('turning the screen', () => {
  /** A run in play with four fruit in a row near 0.5 H, and two fingers each mid-way through a two-fruit chain. */
  function twoChains() {
    const run = started();
    to(run, 400);
    run.state = withFruit(run.state, [{ x: -0.3, y: 0.5 }, { x: -0.1, y: 0.5 }, { x: 0.1, y: 0.5 }, { x: 0.3, y: 0.5 }], 0.08);
    const y = (i: number) => objectAt(run.state.objects[run.state.objects.length - 4 + i], run.state.tick).y;
    run.touchDown(1, -0.42, y(0));
    run.touchMove(1, -0.05, y(1));
    run.touchDown(2, 0.02, y(2) + 0.2);
    run.touchMove(2, 0.02, y(2));
    run.touchMove(2, 0.4, y(3));
    run.step(0);
    expect(run.state.chains.map(c => c.fruit)).toEqual([2, 2]);
    return run;
  }

  it('a flip with two fingers mid-chain pays both bonuses as a lift does, stays in play, and the ids stay dead until they touch down again', () => {
    const lifted = twoChains();
    lifted.touchUp(1);
    lifted.touchUp(2);
    lifted.step(0);
    const flipped = twoChains();
    flipped.flip();
    expect(flipped.state.score).toBe(lifted.state.score);
    expect(flipped.state.score).toBe(4 + 4);
    expect(flipped.state.bigSplashes).toBe(2);
    expect(flipped.state.chains).toEqual([]);
    // Time keeps running: no freeze, no tap, no count.
    expect(flipped.state.hold).toBe('none');
    expect(flipped.state.phase).toBe('play');
    const tick = flipped.state.tick;
    flipped.step(1 / 60);
    expect(flipped.state.tick).toBe(tick + 4);
    // The old ids are dead: their moves and lifts reach nothing, even through a fresh fruit.
    flipped.state = withFruit(flipped.state, [{ x: 0, y: 0.4 }], 0.1);
    const y = objectAt(flipped.state.objects.at(-1)!, flipped.state.tick).y;
    flipped.touchMove(1, -0.3, y);
    flipped.touchMove(1, 0.3, y);
    flipped.touchUp(1);
    flipped.step(0);
    expect(flipped.state.hands.fingers).toEqual([]);
    expect(flipped.state.score).toBe(8);
    // A new touchdown cuts again.
    flipped.touchDown(1, -0.3, y);
    flipped.touchMove(1, 0.3, y);
    flipped.step(0);
    expect(flipped.state.score).toBe(9);
  });

  it('treats a turn within one axis as a flip, both sideways ways and an upright iPad turned over, and a turn between axes as none', () => {
    const { portraitUp, portraitDown, landscapeLeft, landscapeRight, unknown } = ORIENTATION;
    expect([portraitUp, portraitDown, landscapeLeft, landscapeRight]).toEqual([1, 2, 3, 4]);
    expect(isFlip(landscapeLeft, landscapeRight)).toBe(true);
    expect(isFlip(landscapeRight, landscapeLeft)).toBe(true);
    expect(isFlip(portraitUp, portraitDown)).toBe(true);
    expect(isFlip(portraitUp, landscapeLeft)).toBe(false);
    expect(isFlip(landscapeLeft, landscapeLeft)).toBe(false);
    expect(isFlip(unknown, landscapeRight)).toBe(false);
  });

  it('hears one 180° turn as one flip when an ask that went out before it comes back with the old orientation', () => {
    const { landscapeLeft: left, landscapeRight: right } = ORIENTATION;
    let flips = 0;
    const watch = new FlipWatch(() => { flips++; });
    const seed = watch.ask()!;
    watch.answered(seed, left);
    // An ask goes out sideways-left; the screen turns, and the listener hears it first.
    const slow = watch.ask()!;
    watch.heard(right);
    expect(flips).toBe(1);
    // The old answer is dropped, so the next ask's fresh answer is no turn back again.
    watch.answered(slow, left);
    const next = watch.ask()!;
    watch.answered(next, right);
    expect(flips).toBe(1);
    // An ask with nothing heard since counts: a turn only an ask sees (Android's) flips once.
    const own = watch.ask()!;
    watch.answered(own, left);
    expect(flips).toBe(2);
  });

  it('keeps the startup ask\'s answer when the listener reports an unknown orientation while it is out', () => {
    const { landscapeLeft: left, landscapeRight: right, unknown } = ORIENTATION;
    let flips = 0;
    const watch = new FlipWatch(() => { flips++; });
    // The startup ask goes out; a phone lying flat reports unknown before it comes back.
    const startup = watch.ask()!;
    watch.heard(unknown);
    watch.answered(startup, left);
    expect(flips).toBe(0);
    // The answer was kept, so the first 180° turn is heard as one flip.
    watch.heard(right);
    expect(flips).toBe(1);
  });

  it('keeps one ask out at a time, and a failed ask frees the next', () => {
    const watch = new FlipWatch(() => {});
    const first = watch.ask();
    expect(first).not.toBeNull();
    expect(watch.ask()).toBeNull();
    watch.answered(first!, null);
    expect(watch.ask()).not.toBeNull();
  });

  it('freezes on a change of size after the opening settle, waiting for the tap, and not before', () => {
    const early = started();
    to(early, SETTLE_TICKS - 1);
    early.hold();
    expect(early.state.hold).toBe('none');
    const later = started();
    to(later, SETTLE_TICKS + 10);
    later.touchDown(1, 0, 0.3);
    later.step(0);
    later.hold();
    expect(later.state.hold).toBe('tap');
    expect(later.state.hands.fingers).toEqual([]);
    const tick = later.state.tick;
    later.step(1);
    expect(later.state.tick).toBe(tick);
  });
});
